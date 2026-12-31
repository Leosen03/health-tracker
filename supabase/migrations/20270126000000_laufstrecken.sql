-- Aufgabe 4.4: Die Form einer Laufstrecke, ohne Ort.
-- Braucht 20270122000000_strecke.sql und 20270117000000_konto_loeschen.sql. Vor dem Veröffentlichen der App ausführen. Die Datei ergänzt nur, die laufende App stört sie nicht.
-- Jede Person sieht, speichert und löscht nur eigene Strecken.

-- Mit der Person im Verweis kann niemand eine Strecke an ein fremdes Training hängen oder so prüfen, ob es das gibt.
alter table public.workouts add constraint workouts_id_person unique (id, person_id);

create table public.workout_routes (
  workout_id uuid primary key,
  person_id uuid not null default public.current_person() references auth.users (id) on delete cascade,
  -- Höhenmeter bergauf. Leer heißt unbekannt, nie 0.
  climb integer check (climb between 0 and 10000),
  -- Liste aus [Meter nach Osten, Meter nach Norden, gelaufene Meter, Sekunden], alles ab dem Start.
  -- Längen- und Breitengrade kommen nie hierher, die App rechnet sie auf dem Gerät um.
  points jsonb not null check (case when jsonb_typeof(points) = 'array' then jsonb_array_length(points) between 2 and 300 and char_length(points::text) <= 20000 else false end),
  created_at timestamptz not null default now(),
  -- Mit dem Training verschwindet auch seine Strecke.
  foreign key (workout_id, person_id) references public.workouts (id, person_id) on delete cascade
);
create index workout_routes_person on public.workout_routes (person_id);

alter table public.workout_routes enable row level security;

revoke all on public.workout_routes from public, anon, authenticated, service_role;
-- Der Server braucht die Tabelle nur für die Sicherung.
grant select, insert on public.workout_routes to service_role;
-- Die Person fehlt in der Liste: Sie lässt sich nicht mitschicken. Ändern darf niemand.
grant select, delete, insert (workout_id, climb, points) on public.workout_routes to authenticated;

create policy "eigene Zeilen lesen" on public.workout_routes for select to authenticated using (person_id = (select public.current_person()));
create policy "eigene Zeilen anlegen" on public.workout_routes for insert to authenticated with check (person_id = (select public.current_person()));
create policy "eigene Zeilen löschen" on public.workout_routes for delete to authenticated using (person_id = (select public.current_person()));

-- Herunterladen und Löschen ergänzen, ohne den Rest zu überschreiben. Fehlt die Stelle zum Einfügen, bricht die Datei ab.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new := replace(v_old, $a$    'nutrition_goals', ($a$, $b$    'workout_routes', (select coalesce(jsonb_agg(to_jsonb(t) - 'person_id' order by t.created_at, t.workout_id), '[]') from public.workout_routes t),
    'nutrition_goals', ($b$);
  if v_old not like '%public.workout_routes%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für workout_routes fehlt'; end if;
    execute v_new;
  end if;

  v_old := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  v_new := replace(v_old, $a$  delete from public.nutrition_goals $a$, $b$  delete from public.workout_routes where person_id = (select public.current_person());
  delete from public.nutrition_goals $b$);
  if v_old not like '%public.workout_routes%' then
    if v_new = v_old then raise exception 'delete_my_data: Stelle für workout_routes fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
