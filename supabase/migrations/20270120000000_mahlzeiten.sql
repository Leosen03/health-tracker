-- Aufgabe U6: Mahlzeit im Tagesprotokoll.
-- Vor dem Veröffentlichen der App ausführen, sonst lässt sich die Seite „Ernährung“ nicht laden. Die App davor läuft mit dieser Datei weiter.
-- Ändert keine gespeicherte Zeile.

-- Leer heißt: nicht angegeben, etwa bei Einträgen von früher. Dann ordnet die App nach Uhrzeit zu. Wasser gehört zu keiner Mahlzeit.
alter table public.food_log
  add column meal text,
  add constraint food_log_meal check (meal is null or (meal in ('breakfast', 'lunch', 'dinner', 'snack') and not water));

-- Nur beim Eintragen. Lesen und Löschen gelten schon für die ganze Zeile.
grant insert (meal) on public.food_log to authenticated;

-- Herunterladen und Löschen kennen die ganze Zeile und damit auch die neue Spalte. Der Lesezugang nennt jede Spalte einzeln.
-- Nur diese Stelle ergänzen, damit alles andere bleibt. Der Block lässt sich gefahrlos wiederholen.
do $do$
declare
  v_old text := pg_get_functiondef('public.read_values(text, date, date)'::regprocedure);
  v_new text := replace(v_old, $a$'water', water, 'recipe', recipe,$a$, $b$'water', water, 'meal', meal, 'recipe', recipe,$b$);
begin
  if v_old not like '%''water'', water, ''meal'', meal,%' then
    if v_new = v_old then raise exception 'read_values: Stelle für die Mahlzeit fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
