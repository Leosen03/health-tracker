-- Aufgabe 1.11: Die Verbindung mit Garmin.
-- Braucht 20270117000000_konto_loeschen.sql. Vor dem Veröffentlichen der App ausführen. Die Datei ergänzt nur, die laufende App stört sie nicht.

-- Höchstens eine Verbindung je Person. Den Schlüssel verschlüsselt der Server der App, bevor er hierher kommt. Womit, weiß die Datenbank nicht.
create table public.garmin_connections (
  person_id uuid primary key default public.current_person() references auth.users (id) on delete cascade,
  -- Kennung dieser einen Verbindung, nach jedem Verbinden eine neue. Ein Abruf, der noch mit der alten läuft, speichert dann nichts mehr.
  id uuid not null unique default gen_random_uuid(),
  -- Base64. Startwert, Prüfwert und ein einziges Zeichen ergeben schon 40 Zeichen.
  encrypted_key text not null check (char_length(encrypted_key) between 40 and 4000 and encrypted_key ~ '^[A-Za-z0-9+/]+={0,2}$'),
  -- Eine unbekannte Zeitzone scheitert wie in reminders schon beim Speichern. Postgres kennt ein paar mehr als der Server der App, dort scheitert dann nur der Abruf dieser Person.
  time_zone text not null check (char_length(time_zone) between 1 and 64 and (timestamptz '2026-01-01T00:00:00Z' at time zone time_zone) is not null),
  connected_at timestamptz not null default now(),
  last_try_at timestamptz,
  last_success_at timestamptz,
  -- Warum der letzte Abruf nicht oder nur zum Teil geklappt hat. Leer heißt, dass nichts fehlte.
  error text check (error in ('KEY_REJECTED', 'KEY_UNREADABLE', 'RATE_LIMITED', 'UNAVAILABLE'))
);

alter table public.garmin_connections enable row level security;

revoke all on public.garmin_connections from public, anon, authenticated, service_role;
-- Der Server liest die Verbindung und vermerkt Versuch und Ergebnis. Verbinden und trennen kann nur die Person selbst.
grant select, update (last_try_at, last_success_at, error) on public.garmin_connections to service_role;
-- Beim Lesen fehlt encrypted_key: Den Schlüssel bekommt auch die eigene Person nicht zurück. „select *“ scheitert deshalb, die App nennt die Spalten einzeln.
-- Beim Anlegen fehlen Kennung, Person und Stand. Ändern gibt es nicht, neu verbinden ersetzt die Zeile.
grant select (id, person_id, time_zone, connected_at, last_try_at, last_success_at, error), delete, insert (encrypted_key, time_zone) on public.garmin_connections to authenticated;

create policy "eigene Zeilen lesen" on public.garmin_connections for select to authenticated using (person_id = (select public.current_person()));
create policy "eigene Zeilen anlegen" on public.garmin_connections for insert to authenticated with check (person_id = (select public.current_person()));
create policy "eigene Zeilen löschen" on public.garmin_connections for delete to authenticated using (person_id = (select public.current_person()));

-- Verbindet die angemeldete Person. Eine bisherige Verbindung geht ganz, die neue hat ihre eigene Kennung und noch keinen Stand. Scheitert die neue, bleibt die bisherige.
-- Läuft mit den Rechten der Person, denn Löschen und Anlegen darf sie ohnehin. So gelten alle Zugriffsregeln, und ohne Konto wird nichts angelegt.
-- „on conflict do update“ ginge so nicht: Dafür müsste sie Kennung und Stand auch selbst ändern dürfen.
create function public.connect_garmin(p_encrypted_key text, p_time_zone text) returns void
language plpgsql set search_path = '' as $$
declare
  v_person uuid := public.current_person();
begin
  -- Gleichzeitige Aufrufe einer Person laufen nacheinander. Sonst scheiterte der zweite an der Zeile, die der erste gerade anlegt.
  perform pg_advisory_xact_lock(hashtextextended('garmin_connections ' || v_person, 0));
  delete from public.garmin_connections where person_id = v_person;
  insert into public.garmin_connections (encrypted_key, time_zone) values (p_encrypted_key, p_time_zone);
end;
$$;
revoke execute on function public.connect_garmin(text, text) from public, anon, service_role;
grant execute on function public.connect_garmin(text, text) to authenticated;

-- Vergibt den Versuch, bei Garmin abzurufen: für alle Verbindungen, deren letzter mindestens 30 Minuten her ist, oder nur für die von p_person.
-- „incomplete“ heißt: Seit dem Verbinden kam noch nie alles an. Dann holt der Server noch einmal alle 28 Tage statt nur der letzten.
-- Vergeben und Merken sind eine Anweisung. Rufen zwei gleichzeitig auf, wartet der zweite auf den ersten und bekommt dieselbe Verbindung nicht noch einmal.
create function public.take_garmin_connections(p_person uuid default null, p_now timestamptz default now()) returns jsonb
language sql set search_path = '' as $$
  with taken as (
    update public.garmin_connections set last_try_at = p_now
    where (p_person is null or person_id = p_person) and (last_try_at is null or last_try_at <= p_now - interval '30 minutes')
    returning id, person_id, encrypted_key, time_zone, last_success_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'person', person_id, 'encryptedKey', encrypted_key, 'timeZone', time_zone, 'incomplete', last_success_at is null)), '[]') from taken;
$$;
revoke execute on function public.take_garmin_connections(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.take_garmin_connections(uuid, timestamptz) to service_role;

-- Speichert, was ein Abruf ergeben hat: Werte, einen Fehler oder beides. Antwort: false, wenn es die Verbindung nicht mehr gibt, dann ändert sich nichts.
-- Person und Zeitzone stehen in der Verbindung, der Server schickt sie nicht mit. Ob ein Wert möglich ist, prüft er vorher.
create function public.save_garmin(p_connection uuid, p_metrics jsonb, p_error text default null) returns boolean
language plpgsql set search_path = '' as $$
declare
  v_person uuid;
  v_time_zone text;
begin
  -- Die Verbindung zuerst: Trennen, neu Verbinden und „Alles löschen“ warten dann, bis hier alles gespeichert ist. Waren sie schneller, gibt es sie nicht mehr.
  select person_id, time_zone into v_person, v_time_zone from public.garmin_connections where id = p_connection for update;
  if not found then return false; end if;

  -- Mehr als diese vier liefert Garmin nicht. Kommt etwas anderes an, stimmt beim Abruf etwas nicht, und nichts davon gilt.
  if exists (select from jsonb_array_elements(p_metrics) as item where (item ->> 'metric' in ('steps', 'resting_hr', 'hrv_garmin', 'sleep_minutes')) is not true) then
    raise check_violation;
  end if;

  -- Wie in save_ingest: Kommt ein Tag doppelt vor, gilt der letzte Eintrag.
  insert into public.daily_metrics (person_id, day, metric, source, value, time_zone)
  select distinct on (day, metric) v_person, day, metric, 'garmin', value, v_time_zone
  from (
    select (item ->> 'day')::date as day, item ->> 'metric' as metric, (item ->> 'value')::double precision as value, position
    from jsonb_array_elements(p_metrics) with ordinality as list (item, position)
  ) as incoming
  order by day, metric, position desc
  on conflict (person_id, day, metric, source)
  do update set value = excluded.value, time_zone = excluded.time_zone, updated_at = now();

  update public.garmin_connections set last_success_at = case when p_error is null then now() else last_success_at end, error = p_error where id = p_connection;
  return true;
exception when check_violation or not_null_violation or data_exception then
  -- Eigener Text: Der der Datenbank nennt den Wert oder die ganze Zeile, hier also Werte oder den verschlüsselten Schlüssel. Das stünde dann im Protokoll.
  raise exception 'Garmin-Werte abgelehnt' using errcode = 'check_violation';
end;
$$;
revoke execute on function public.save_garmin(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.save_garmin(uuid, jsonb, text) to service_role;

-- Herunterladen und Löschen ergänzen, ohne den Rest zu überschreiben. Fehlt die Stelle zum Einfügen, bricht die Datei ab.
-- Herunterladen läuft mit den Rechten der Person und nennt deshalb die Spalten einzeln, ohne den Schlüssel.
-- Löschen beginnt mit der Verbindung und kommt dann zu den Tageswerten, wie save_garmin. Sonst bliebe ein Wert zurück, der im selben Moment ankommt.
-- Davor nimmt es dieselbe Sperre wie connect_garmin. Sonst übersähe es eine Verbindung, die gerade entsteht, und deren erster Abruf und das Löschen könnten sich gegenseitig blockieren.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new := replace(v_old, $a$    'nutrition_goals', ($a$, $b$    'garmin_connections', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'time_zone', t.time_zone, 'connected_at', t.connected_at,
      'last_try_at', t.last_try_at, 'last_success_at', t.last_success_at, 'error', t.error)), '[]') from public.garmin_connections t),
    'nutrition_goals', ($b$);
  if v_old not like '%public.garmin_connections%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für garmin_connections fehlt'; end if;
    execute v_new;
  end if;

  v_old := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  v_new := replace(v_old, $a$  delete from public.daily_metrics $a$, $b$  perform pg_advisory_xact_lock(hashtextextended('garmin_connections ' || (select public.current_person()), 0));
  delete from public.garmin_connections where person_id = (select public.current_person());
  delete from public.daily_metrics $b$);
  if v_old not like '%public.garmin_connections%' then
    if v_new = v_old then raise exception 'delete_my_data: Stelle für garmin_connections fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
