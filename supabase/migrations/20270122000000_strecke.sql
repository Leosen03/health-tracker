-- Aufgabe U12: Freiwillige Strecke bei eigenen Läufen.
-- Braucht 20270110000000_trainings.sql. Vor dem Veröffentlichen der App ausführen, sonst lassen sich Trainings nicht laden.
-- Es kommt nur eine Spalte dazu. Gespeicherte Trainings bleiben, wie sie sind, und die alte App läuft weiter.

-- In Metern. Leer heißt: nicht eingetragen, nie 0. Nur ein Lauf hat eine Strecke.
alter table public.workouts add column distance_m integer
  constraint workouts_distance check (distance_m is null or (program = 'lauf' and distance_m between 100 and 100000));

-- Anlegen ja, ändern nein: Eine falsche Strecke heißt löschen und neu eintragen, wie bei jedem Training.
grant insert (distance_m) on public.workouts to authenticated;

-- Herunterladen, Löschen und die Sicherung arbeiten mit ganzen Zeilen und kennen die Spalte damit schon.
-- Das prüfen die Tests. Fehlt eine der Stellen, soll die Datei hier abbrechen, statt eine Lücke zu lassen.
do $do$
begin
  if pg_get_functiondef('public.export_my_data()'::regprocedure) not like '%to_jsonb(t) - ''person_id''%public.workouts%' then raise exception 'export_my_data: Trainings fehlen'; end if;
  if pg_get_functiondef('public.delete_my_data()'::regprocedure) not like '%delete from public.workouts%' then raise exception 'delete_my_data: Trainings fehlen'; end if;
end;
$do$;
