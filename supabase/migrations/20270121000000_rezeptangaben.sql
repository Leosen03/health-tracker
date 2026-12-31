-- Aufgabe U8: Mahlzeit, Dauer und „Vegetarisch“ im Rezept.
-- Vor dem Veröffentlichen der App ausführen, sonst lässt sich die Seite „Ernährung“ nicht laden. Die App davor läuft mit dieser Datei weiter.
-- Ändert keine gespeicherte Zeile.

-- Alles freiwillig. Leer heißt: nicht angegeben. Aus den Zutaten schätzt das niemand, bei „Vegetarisch“ heißt leer also nicht „nein“.
alter table public.recipes
  add column meal text,
  add column minutes smallint,
  add column vegetarian boolean,
  add constraint recipes_meal check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  add constraint recipes_minutes check (minutes between 1 and 1440);

-- Zum Ändern reicht das: Neue Rezepte legt save_recipe zuerst ohne die Angaben an.
grant update (meal, minutes, vegetarian) on public.recipes to authenticated;

-- Zweite Fassung mit den Angaben. Die erste aus 20270108000000 bleibt für die App davor und lässt gespeicherte Angaben stehen.
-- Keine Vorgabewerte: So passt ein Aufruf mit vier Angaben nur zur ersten Fassung.
-- Beides in einem Schritt: Scheitert eine Angabe oder eine Zutat, ändert sich nichts. Gilt mit den Rechten der angemeldeten Person.
create function public.save_recipe(p_id uuid, p_name text, p_portions integer, p_items jsonb, p_meal text, p_minutes integer, p_vegetarian boolean) returns text
language plpgsql set search_path = '' as $$
begin
  perform public.save_recipe(p_id, p_name, p_portions, p_items);
  update public.recipes set meal = p_meal, minutes = p_minutes, vegetarian = p_vegetarian where id = p_id;
  return 'ok';
end;
$$;
revoke execute on function public.save_recipe(uuid, text, integer, jsonb, text, integer, boolean) from public, anon, service_role;
grant execute on function public.save_recipe(uuid, text, integer, jsonb, text, integer, boolean) to authenticated;

-- Herunterladen und Löschen kennen die ganze Zeile und damit auch die neuen Spalten. Der Lesezugang nennt jede Spalte einzeln.
-- Nur diese Stelle ergänzen, damit alles andere bleibt. Der Block lässt sich gefahrlos wiederholen.
do $do$
declare
  v_old text := pg_get_functiondef('public.read_values(text, date, date)'::regprocedure);
  v_new text := replace(v_old, $a$'name', name, 'portions', portions,$a$, $b$'name', name, 'portions', portions, 'meal', meal, 'minutes', minutes, 'vegetarian', vegetarian,$b$);
begin
  if v_old not like '%''portions'', portions, ''meal'', meal,%' then
    if v_new = v_old then raise exception 'read_values: Stelle für die Angaben zum Rezept fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
