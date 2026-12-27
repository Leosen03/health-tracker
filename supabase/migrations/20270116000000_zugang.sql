-- Aufgabe 6.14: Neue Konten entstehen nur mit einem Einladungscode, höchstens 20 insgesamt. Dazu die Einwilligung jeder Person.
-- Ausführen, bevor auf dem Server REGISTRIERUNG gesetzt wird. Die Datei ergänzt nur, die laufende App stört sie nicht.
-- 20270115000000_freigaben_entfallen.sql läuft davor oder danach, das Ergebnis ist dasselbe.

create table public.invite_codes (
  -- Nur die SHA-256-Prüfsumme. Der Code selbst steht nirgends.
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  -- Wer eingeladen hat. Welches Konto damit entstanden ist, steht nirgends.
  person_id uuid not null default public.current_person(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  -- Fehlt, solange der Code offen ist.
  used_at timestamptz
);

-- Welcher Fassung des Textes auf /einwilligung die Person wann zugestimmt hat. Die Fassung ist das Datum der letzten Änderung am Text.
create table public.consents (
  person_id uuid not null default public.current_person(),
  version text not null check (version ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  agreed_at timestamptz not null default now(),
  primary key (person_id, version)
);

alter table public.invite_codes enable row level security;
alter table public.consents enable row level security;

-- Person, Zeitpunkte und Ablauf legt allein die Datenbank fest. Zum Ändern hat niemand ein Recht, und an die Codes kommt der Server nur über die zwei Funktionen unten.
revoke all on public.invite_codes, public.consents from public, anon, authenticated, service_role;
grant select, delete, insert (code_hash) on public.invite_codes to authenticated;
grant select, delete, insert (version) on public.consents to authenticated;
grant select, insert on public.consents to service_role; -- für die Sicherung

create policy "eigene Zeilen lesen" on public.invite_codes for select to authenticated using (person_id = (select public.current_person()));
create policy "eigene Zeilen anlegen" on public.invite_codes for insert to authenticated with check (person_id = (select public.current_person()));
create policy "eigene Zeilen löschen" on public.invite_codes for delete to authenticated using (person_id = (select public.current_person()));

create policy "eigene Zeilen lesen" on public.consents for select to authenticated using (person_id = (select public.current_person()));
create policy "eigene Zeilen anlegen" on public.consents for insert to authenticated with check (person_id = (select public.current_person()));
create policy "eigene Zeilen löschen" on public.consents for delete to authenticated using (person_id = (select public.current_person()));

-- Höchstens fünf offene Codes je Person. Läuft nach dem Anlegen und sieht deshalb alle Zeilen derselben Anweisung.
-- Zuerst sperren, dann zählen: Gleichzeitige Aufrufe einer Person kommen nacheinander dran, sonst sähe keiner die Codes des anderen.
create function public.limit_open_invite_codes() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('invite_codes ' || new.person_id, 0));
  if (select count(*) from public.invite_codes where person_id = new.person_id and used_at is null and expires_at > now()) > 5 then
    raise exception 'Höchstens fünf offene Codes' using errcode = 'check_violation'; -- eigener Text, damit weder Prüfsumme noch Kennung in der Meldung steht
  end if;
  return null;
end;
$$;
create trigger limit_open_invite_codes after insert on public.invite_codes for each row execute function public.limit_open_invite_codes();

-- Löst einen Code ein, alles in einem Schritt. Danach legt der Server das Konto an.
-- 'invalid' heißt unbekannt, benutzt oder abgelaufen. Was davon zutrifft, verrät die Antwort nicht. Bei 'full' bleibt der Code offen.
-- Braucht die Rechte des Besitzers, weil der Server auth.users nicht lesen darf. Ausführen darf sie nur der Server.
create function public.redeem_invite_code(p_code_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz;
begin
  -- Einlösungen kommen nacheinander dran, sonst sähen zwei gleichzeitige beide noch 19 Konten. Anlegen, Zurückziehen und Freigeben warten solange mit.
  -- Die festen Tests kennen nur eine Verbindung. Von Hand mit vielen gleichzeitigen in Postgres 17 geprüft, ebenso die Sperre oben.
  lock table public.invite_codes in share row exclusive mode;
  v_now := clock_timestamp(); -- now() wäre der Zeitpunkt vor dem Warten
  -- Vor der Zahl der Konten: Ob es voll ist, erfährt nur, wer einen gültigen Code hat.
  if not exists (select from public.invite_codes where code_hash = p_code_hash and used_at is null and expires_at > v_now) then
    return 'invalid';
  end if;
  -- Das Konto entsteht erst nach dem Einlösen, deshalb zählt der Code eine Minute lang mit. Ist es schon da, zählt es solange doppelt.
  -- Das ist Absicht: lieber kurz zu viel gezählt als ein Konto über der Grenze.
  if (select count(*) from auth.users) + (select count(*) from public.invite_codes where used_at > v_now - interval '1 minute') >= 20 then
    return 'full';
  end if;
  update public.invite_codes set used_at = v_now where code_hash = p_code_hash;
  return 'ok';
end;
$$;

-- Macht einen eingelösten Code wieder frei, wenn das Konto nicht entstanden ist. Der Ablauf bleibt, wie er war. Falsch, wenn es nichts freizugeben gab.
create function public.release_invite_code(p_code_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.invite_codes set used_at = null where code_hash = p_code_hash and used_at is not null;
  return found;
end;
$$;

revoke execute on function public.limit_open_invite_codes(), public.redeem_invite_code(text), public.release_invite_code(text) from public, anon, authenticated, service_role;
grant execute on function public.redeem_invite_code(text), public.release_invite_code(text) to service_role;

-- „Alle Daten herunterladen“ und „Alle Daten löschen“ kennen auch Codes und Einwilligung. Ergänzt den Stand, der gerade gilt. Lässt sich gefahrlos wiederholen.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new := replace(v_old, $a$    'settings', ($a$, $b$    'consents', (select coalesce(jsonb_agg(to_jsonb(t) - 'person_id' order by t.agreed_at, t.version), '[]') from public.consents t),
    'invite_codes', (select coalesce(jsonb_agg(to_jsonb(t) - 'person_id' order by t.created_at, t.code_hash), '[]') from public.invite_codes t),
    'settings', ($b$);
  if v_old not like '%public.invite_codes%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für invite_codes fehlt'; end if;
    execute v_new;
  end if;

  v_old := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  v_new := replace(v_old, $a$  delete from public.settings $a$, $b$  delete from public.consents where person_id = public.current_person();
  delete from public.invite_codes where person_id = public.current_person();
  delete from public.settings $b$);
  if v_old not like '%public.invite_codes%' then
    if v_new = v_old then raise exception 'delete_my_data: Stelle für invite_codes fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
