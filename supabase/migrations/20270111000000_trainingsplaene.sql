-- Aufgaben 4.1 und 4.3: Eigene Trainingspläne, das Ziel mit Schritten und Läufen, dazu „Halten“ als drittes Ziel.
-- Braucht 20270110000000_trainings.sql. Vor dem Veröffentlichen der App ausführen, sonst lassen sich Pläne nicht speichern.
-- Jede Person sieht, ändert und löscht nur eigene Zeilen.

-- Ein Plan kommt immer in einem Zug. So gibt es nie einen halben, und bei zwei Geräten gilt der zuletzt gespeicherte ganz.
create table public.training_plans (
  id uuid primary key,
  person_id uuid not null default public.current_person(),
  name text not null check (char_length(name) between 1 and 40),
  -- Liste aus {name, items: [{exercise, sets, from, to, rest, finish?}]}. Die Einzelheiten prüft die App.
  -- „case“ legt die Reihenfolge fest: Die Länge gibt es nur bei Listen.
  days jsonb not null check (case when jsonb_typeof(days) = 'array' then jsonb_array_length(days) between 1 and 7 and char_length(days::text) <= 20000 else false end),
  created_at timestamptz not null default now()
);
create index training_plans_person_time on public.training_plans (person_id, created_at desc);

-- Höchstens eine Zeile je Person. Das Kalorienziel steht in nutrition_goals, damit es das nur einmal gibt. Leer heißt kein Ziel.
create table public.training_goals (
  person_id uuid primary key default public.current_person(),
  goal text not null check (goal in ('build', 'lose', 'keep')),
  steps integer check (steps between 1000 and 50000),
  runs integer check (runs between 1 and 7),
  run_minutes integer check (run_minutes between 5 and 180),
  check ((runs is null) = (run_minutes is null))
);

alter table public.workouts drop constraint workouts_goal_check;
alter table public.workouts add constraint workouts_goal_check check (goal in ('build', 'lose', 'keep'));

alter table public.training_plans enable row level security;
alter table public.training_goals enable row level security;

revoke all on public.training_plans, public.training_goals from public, anon, authenticated, service_role;
-- Der Server braucht die Tabellen nur für die Sicherung.
grant select, insert on public.training_plans, public.training_goals to service_role;
-- Die Person fehlt in den Listen: Sie lässt sich weder mitschicken noch ändern.
grant select, delete, insert (id, name, days), update (name, days) on public.training_plans to authenticated;
grant select, delete, insert (goal, steps, runs, run_minutes), update (goal, steps, runs, run_minutes) on public.training_goals to authenticated;

create policy "eigene Zeilen lesen" on public.training_plans for select to authenticated using (person_id = (select public.current_person()));
create policy "eigene Zeilen anlegen" on public.training_plans for insert to authenticated with check (person_id = (select public.current_person()));
create policy "eigene Zeilen ändern" on public.training_plans for update to authenticated
  using (person_id = (select public.current_person())) with check (person_id = (select public.current_person()));
create policy "eigene Zeilen löschen" on public.training_plans for delete to authenticated using (person_id = (select public.current_person()));

create policy "eigene Zeilen lesen" on public.training_goals for select to authenticated using (person_id = (select public.current_person()));
create policy "eigene Zeilen anlegen" on public.training_goals for insert to authenticated with check (person_id = (select public.current_person()));
create policy "eigene Zeilen ändern" on public.training_goals for update to authenticated
  using (person_id = (select public.current_person())) with check (person_id = (select public.current_person()));
create policy "eigene Zeilen löschen" on public.training_goals for delete to authenticated using (person_id = (select public.current_person()));

-- Herunterladen und Löschen ergänzen wie in 20270110000000. Der Block lässt sich gefahrlos wiederholen.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new := replace(v_old, $a$    'nutrition_goals', ($a$, $b$    'training_plans', (select coalesce(jsonb_agg(to_jsonb(t) - 'person_id' order by t.created_at, t.id), '[]') from public.training_plans t),
    'training_goals', (select coalesce(jsonb_agg(to_jsonb(t) - 'person_id'), '[]') from public.training_goals t),
    'nutrition_goals', ($b$);
  if v_old not like '%public.training_plans%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für training_plans fehlt'; end if;
    execute v_new;
  end if;

  v_old := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  v_new := replace(v_old, $a$  delete from public.nutrition_goals $a$, $b$  delete from public.training_plans where person_id = public.current_person();
  delete from public.training_goals where person_id = public.current_person();
  delete from public.nutrition_goals $b$);
  if v_old not like '%public.training_plans%' then
    if v_new = v_old then raise exception 'delete_my_data: Stelle für training_plans fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
