-- Aufgaben 4.5 und 1.14: Eigene Übungen und die selbst zusammengestellte Startseite.
-- Braucht 20270111000000_trainingsplaene.sql. Vor dem Veröffentlichen der App ausführen, sonst lässt sich beides nicht speichern.
-- Jede Person sieht, ändert und löscht nur eigene Zeilen.

create table public.training_exercises (
  person_id uuid not null default public.current_person(),
  -- „eigen-<Kennung>-<Gerät><Zählweise>-<Hauptmuskeln>-<helfende Muskeln>“, Aufbau in training/eigene.ts.
  -- Pläne und Trainings nennen denselben Schlüssel. Er ändert sich nie, umbenennen geht trotzdem.
  key text not null check (key ~ '^eigen-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-[a-h][rstuc]-[a-p]{1,16}-[a-p]{0,16}$'),
  name text not null check (char_length(name) between 1 and 40),
  -- Aus der Liste genommen. Die Zeile bleibt, damit alte Trainings den Namen noch kennen.
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  -- Mit der Person im Schlüssel verrät ein Fehler nie, ob es die Kennung bei jemand anderem gibt.
  primary key (person_id, key)
);

alter table public.training_exercises enable row level security;

revoke all on public.training_exercises from public, anon, authenticated, service_role;
-- Der Server braucht die Tabelle nur für die Sicherung.
grant select, insert on public.training_exercises to service_role;
-- Die Person fehlt in den Listen: Sie lässt sich weder mitschicken noch ändern.
grant select, delete, insert (key, name), update (name, hidden) on public.training_exercises to authenticated;

create policy "eigene Zeilen lesen" on public.training_exercises for select to authenticated using (person_id = (select public.current_person()));
create policy "eigene Zeilen anlegen" on public.training_exercises for insert to authenticated with check (person_id = (select public.current_person()));
create policy "eigene Zeilen ändern" on public.training_exercises for update to authenticated
  using (person_id = (select public.current_person())) with check (person_id = (select public.current_person()));
create policy "eigene Zeilen löschen" on public.training_exercises for delete to authenticated using (person_id = (select public.current_person()));

-- Was auf „Heute“ steht, in dieser Reihenfolge. Leer heißt: wie von der App vorgesehen. Unbekannte Namen übergeht die App.
-- Wer die Startseite anpasst, hat vielleicht noch keine Uhr gewählt.
alter table public.settings alter column watch drop not null;
alter table public.settings add column home jsonb
  check (case when jsonb_typeof(home) = 'array' then jsonb_array_length(home) <= 20 and char_length(home::text) <= 500 else home is null end);
grant insert (home), update (home) on public.settings to authenticated;

-- Herunterladen und Löschen ergänzen wie in 20270110000000. Der Block lässt sich gefahrlos wiederholen. `settings` ist dort schon ganz dabei.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new := replace(v_old, $a$    'nutrition_goals', ($a$, $b$    'training_exercises', (select coalesce(jsonb_agg(to_jsonb(t) - 'person_id' order by t.created_at, t.key), '[]') from public.training_exercises t),
    'nutrition_goals', ($b$);
  if v_old not like '%public.training_exercises%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für training_exercises fehlt'; end if;
    execute v_new;
  end if;

  v_old := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  v_new := replace(v_old, $a$  delete from public.nutrition_goals $a$, $b$  delete from public.training_exercises where person_id = public.current_person();
  delete from public.nutrition_goals $b$);
  if v_old not like '%public.training_exercises%' then
    if v_new = v_old then raise exception 'delete_my_data: Stelle für training_exercises fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
