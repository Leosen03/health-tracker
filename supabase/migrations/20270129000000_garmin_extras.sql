-- Aufgabe 2.8: Weitere Werte von Garmin, etwa Body Battery und Stress. Sie stehen in health_values, als Werte für den ganzen Tag.
-- Braucht 20270105000000_alle_werte.sql und 20270127000000_garmin.sql. Die Datei ergänzt nur eine Funktion, die laufende App stört sie nicht.
-- Herunterladen, Löschen und Sicherung kennen health_values schon.

-- Speichert, was ein Abruf ergeben hat. p_values: [{ day, metric, value, unit }]. Antwort: false, wenn es die Verbindung nicht mehr gibt, dann ändert sich nichts.
-- Person und Zeitzone stehen in der Verbindung, der Server schickt sie nicht mit. Ob ein Wert möglich ist, prüft er vorher.
create function public.save_garmin_values(p_connection uuid, p_values jsonb) returns boolean
language plpgsql set search_path = '' as $$
declare
  v_person uuid;
  v_time_zone text;
begin
  -- Wie in save_garmin zuerst die Verbindung: Trennen und „Alles löschen“ warten dann, bis hier alles gespeichert ist. Waren sie schneller, gibt es sie nicht mehr.
  select person_id, time_zone into v_person, v_time_zone from public.garmin_connections where id = p_connection for update;
  if not found then return false; end if;

  -- Kommt etwas anderes an, stimmt beim Abruf etwas nicht, und nichts davon gilt.
  if exists (select from jsonb_array_elements(p_values) as item where (item ->> 'metric' in ('body_battery_high', 'stress', 'oxygen_saturation', 'vo2max')) is not true) then
    raise check_violation;
  end if;

  -- Ersetzen heißt hier löschen und neu anlegen, wie in save_health_values. Andere Tage und Quellen bleiben.
  delete from public.health_values as old using jsonb_array_elements(p_values) as item
  where old.person_id = v_person and old.source = 'garmin' and old.hour = 24 and old.metric = item ->> 'metric' and old.day = (item ->> 'day')::date;

  -- Kommt ein Tag doppelt vor, gilt der letzte Eintrag.
  insert into public.health_values (person_id, metric, source, day, hour, samples, total, minimum, average, maximum, unit, time_zone)
  select distinct on (day, metric) v_person, metric, 'garmin', day, 24, 1, value, value, value, value, unit, v_time_zone
  from (
    select (item ->> 'day')::date as day, item ->> 'metric' as metric, (item ->> 'value')::double precision as value, item ->> 'unit' as unit, position
    from jsonb_array_elements(p_values) with ordinality as list (item, position)
  ) as incoming
  order by day, metric, position desc;
  return true;
exception when check_violation or not_null_violation or data_exception then
  -- Eigener Text: Der der Datenbank nennt die ganze Zeile, also Werte. Das stünde dann im Protokoll.
  raise exception 'Garmin-Werte abgelehnt' using errcode = 'check_violation';
end;
$$;
revoke execute on function public.save_garmin_values(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_garmin_values(uuid, jsonb) to service_role;
