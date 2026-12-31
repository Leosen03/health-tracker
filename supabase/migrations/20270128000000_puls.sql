-- Aufgabe 4.2: Der Puls während eines Trainings.
-- Braucht 20270126000000_laufstrecken.sql. Vor dem Veröffentlichen der App ausführen. Die Datei ergänzt nur, die laufende App stört sie nicht.
-- Jede Person sieht und löscht nur eigene Werte. Der übrige Tag bleibt bei Stundenwerten in health_values.

create table public.workout_pulse (
  workout_id uuid primary key,
  person_id uuid not null default public.current_person() references auth.users (id) on delete cascade,
  -- Die höchste einzelne Messung. Die Punkte sind schon gemittelt.
  highest smallint not null check (highest between 20 and 300),
  -- Liste aus [Sekunden ab dem Start, Schläge pro Minute].
  points jsonb not null check (case when jsonb_typeof(points) = 'array' then jsonb_array_length(points) between 10 and 300 and char_length(points::text) <= 10000 else false end),
  -- Von der Uhr gemessen, dazu der Ruheumsatz dieser Zeit wie bei der Schätzung. Leer heißt: nicht genug angekommen. Dann gilt weiter die Schätzung in workouts.
  kcal integer check (kcal between 1 and 5000),
  created_at timestamptz not null default now(),
  -- Mit dem Training verschwindet auch sein Puls.
  foreign key (workout_id, person_id) references public.workouts (id, person_id) on delete cascade
);
create index workout_pulse_person on public.workout_pulse (person_id);

alter table public.workout_pulse enable row level security;

revoke all on public.workout_pulse from public, anon, authenticated, service_role;
grant select, insert, update (highest, points, kcal) on public.workout_pulse to service_role;
-- Gemessene Kalorien ersetzen die geschätzten, damit alle Summen dieselbe Zahl benutzen.
grant update (kcal) on public.workouts to service_role;
-- Anlegen braucht der Import. Person und Kalorien lassen sich nicht mitschicken, ändern darf niemand.
grant select, delete, insert (workout_id, highest, points) on public.workout_pulse to authenticated;

create policy "eigene Zeilen lesen" on public.workout_pulse for select to authenticated using (person_id = (select public.current_person()));
create policy "eigene Zeilen anlegen" on public.workout_pulse for insert to authenticated with check (person_id = (select public.current_person()));
create policy "eigene Zeilen löschen" on public.workout_pulse for delete to authenticated using (person_id = (select public.current_person()));

-- p_pulse: [{ workout_id, highest, points }], p_kcal: [{ workout_id, kcal }] mit aktiven Kalorien ohne Ruheumsatz, jedes Training höchstens einmal.
-- Trainings mit Strecke bleiben außen vor: Ihre Dauer zählt ohne Pausen, das Ende ist hier also unbekannt. Ihren Puls bringt der Import mit.
-- Jeder Tag kommt mehrmals an. Eine lückenhafte Übertragung ersetzt keine vollere.
-- Kalorien zählen nur, wenn es zu dem Training einen Puls gibt: Erst dann ist sicher, dass die Uhr es aufgezeichnet hat.
-- Falsch, wenn der Schlüssel gesperrt ist.
create function public.save_workout_pulse(p_key_hash text, p_pulse jsonb, p_kcal jsonb) returns boolean
language plpgsql set search_path = '' as $$
declare
  v_person uuid;
begin
  -- Löschen und Übertragung warten aufeinander, siehe 20261226000000.
  lock table public.ingest_keys in access share mode;
  v_person := public.ingest_person(p_key_hash);
  if v_person is null then
    return false;
  end if;

  insert into public.workout_pulse as saved (workout_id, person_id, highest, points)
  select workouts.id, v_person, item.highest, item.points
  from jsonb_to_recordset(p_pulse) as item (workout_id uuid, highest smallint, points jsonb)
  join public.workouts on workouts.id = item.workout_id and workouts.person_id = v_person
  where not exists (select from public.workout_routes where workout_routes.workout_id = workouts.id)
  order by workouts.id
  on conflict (workout_id) do update set highest = excluded.highest, points = excluded.points
    where jsonb_array_length(excluded.points) >= jsonb_array_length(saved.points);

  -- Die geschätzten Kalorien enthalten den Ruheumsatz, die Uhr nennt nur, was dazukam. Damit alle Summen dasselbe meinen, kommt er hier dazu,
  -- gerechnet wie `restingRate` in training/kalorien.ts. Ohne Gewicht bleibt es bei dem, was da ist.
  with body as (
    select workouts.id, workouts.seconds, entry.weight, profile.height, profile.age
    from public.workouts
    cross join lateral (
      select weight from public.weight_entries where person_id = v_person
      order by day > (workouts.started_at at time zone workouts.time_zone)::date, abs(day - (workouts.started_at at time zone workouts.time_zone)::date) limit 1
    ) as entry
    left join public.weight_profile as profile on profile.person_id = v_person
    where workouts.person_id = v_person and not exists (select from public.workout_routes where workout_routes.workout_id = workouts.id)
  ), measured as (
    update public.workout_pulse as saved
    set kcal = least(5000, round(item.kcal + body.seconds / 60.0 * coalesce((10 * body.weight + 6.25 * body.height - 5 * body.age + 5) / 1440, body.weight / 60)))
    from jsonb_to_recordset(p_kcal) as item (workout_id uuid, kcal integer) join body on body.id = item.workout_id
    where saved.workout_id = item.workout_id and saved.person_id = v_person
    returning saved.workout_id, saved.kcal
  )
  update public.workouts set kcal = measured.kcal from measured where workouts.id = measured.workout_id and workouts.person_id = v_person;
  return true;
end;
$$;

revoke execute on function public.save_workout_pulse(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_workout_pulse(text, jsonb, jsonb) to service_role;

-- Herunterladen und Löschen ergänzen, ohne den Rest zu überschreiben. Fehlt die Stelle zum Einfügen, bricht die Datei ab.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new := replace(v_old, $a$    'nutrition_goals', ($a$, $b$    'workout_pulse', (select coalesce(jsonb_agg(to_jsonb(t) - 'person_id' order by t.created_at, t.workout_id), '[]') from public.workout_pulse t),
    'nutrition_goals', ($b$);
  if v_old not like '%public.workout_pulse%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für workout_pulse fehlt'; end if;
    execute v_new;
  end if;

  v_old := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  v_new := replace(v_old, $a$  delete from public.nutrition_goals $a$, $b$  delete from public.workout_pulse where person_id = (select public.current_person());
  delete from public.nutrition_goals $b$);
  if v_old not like '%public.workout_pulse%' then
    if v_new = v_old then raise exception 'delete_my_data: Stelle für workout_pulse fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
