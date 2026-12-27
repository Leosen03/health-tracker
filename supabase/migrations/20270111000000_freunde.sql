-- Stufe 6, Block A: Profil und Freunde (6.7 bis 6.9), siehe tasks/plan-freunde-gruppen.md.
-- Vor dem Veröffentlichen der App ausführen, sonst lassen sich „Profil“ und „Freunde“ nicht laden. Die Datei ergänzt nur, die laufende App stört sie nicht.

-- Die Tabellen hier sind für angemeldete Personen ganz verschlossen. Lesen und Ändern geht nur über die Funktionen unten.
-- Sie laufen mit den Rechten ihres Besitzers, an den Zugriffsregeln vorbei. Deshalb gilt für jede: Die Person kommt aus current_person(),
-- nie aus einer Angabe, und jedes Feld der Antwort ist einzeln genannt. Welche Funktionen das dürfen, prüft tests/unit/zugriffsrechte.test.ts.

create table public.profiles (
  person_id uuid primary key,
  -- Damit nennen andere diese Person. Die Kennung des Kontos erfährt niemand.
  id uuid not null unique default gen_random_uuid(),
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated, service_role;
-- Der Server braucht die Tabelle nur für die Sicherung.
grant select, insert on public.profiles to service_role;

-- Alles für die Seiten „Profil“ und „Freunde“ in einer Antwort.
create function public.my_circle() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profile', (select jsonb_build_object('id', p.id, 'username', p.username, 'created_at', p.created_at) from public.profiles p where p.person_id = public.current_person())
  );
$$;

-- Wählt oder ändert den Benutzernamen. Vergebene und ungültige Namen lehnt die Tabelle ab.
-- Ohne Namen gibt es kein Profil: null entfernt es, das braucht delete_my_data().
create function public.set_username(p_username text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_username is null then
    delete from public.profiles where person_id = public.current_person();
  else
    insert into public.profiles (person_id, username) values (public.current_person(), p_username)
    on conflict (person_id) do update set username = excluded.username;
  end if;
exception when unique_violation then
  -- Der eigene Text der Datenbank nennt den Namen, und der stünde dann im Protokoll.
  raise exception 'Name vergeben' using errcode = 'unique_violation';
end;
$$;

revoke execute on function public.my_circle(), public.set_username(text) from public, anon, service_role;
grant execute on function public.my_circle(), public.set_username(text) to authenticated;

-- Herunterladen und Löschen ergänzen, ohne den Rest zu überschreiben, wie in 20270110000000. Der Block lässt sich gefahrlos wiederholen.
-- Beide Funktionen behalten die Rechte der angemeldeten Person: Sie filtern nicht selbst und gäben sonst die Daten aller heraus.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new := replace(v_old, $a$    'settings', ($a$, $b$    'profiles', (select jsonb_path_query_array(public.my_circle(), '$.profile ? (@ != null)')),
    'settings', ($b$);
  if v_old not like '%public.my_circle()%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für profiles fehlt'; end if;
    execute v_new;
  end if;

  v_old := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  v_new := replace(v_old, $a$  delete from public.settings $a$, $b$  perform public.set_username(null);
  delete from public.settings $b$);
  if v_old not like '%public.set_username(null)%' then
    if v_new = v_old then raise exception 'delete_my_data: Stelle für profiles fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
