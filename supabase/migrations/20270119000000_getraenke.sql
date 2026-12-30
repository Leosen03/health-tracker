-- Aufgabe U4: Name des Getränks im Tagebuch.
-- Vor dem Veröffentlichen der App ausführen, sonst lässt sich die Seite „Tagebuch“ nicht anzeigen.
-- Die bisherige App stört die neue Spalte nicht. Ein zweiter Lauf ändert nichts.

-- Freiwillig: Frei eingetipptes Koffein und alle älteren Einträge haben keinen Namen.
alter table public.entries add column if not exists drink text check (char_length(drink) between 1 and 40);

grant insert (drink), update (drink) on public.entries to authenticated;

-- Herunterladen, Löschen und Sicherung nehmen immer ganze Zeilen und kennen die Spalte damit schon.
-- Der Lesezugang zählt seine Felder einzeln auf und wird nur an dieser Stelle ergänzt.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.read_values(text, date, date)'::regprocedure);
  v_new := replace(v_old, $a$'caffeineMg', caffeine_mg,$a$, $b$'caffeineMg', caffeine_mg, 'drink', drink,$b$);
  if v_old not like $c$%'drink', drink,%$c$ then
    if v_new = v_old then raise exception 'read_values: Stelle für drink fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
