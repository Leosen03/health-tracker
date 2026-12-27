-- Aufgabe 6.13: Die alten Freigaben entfallen, an ihre Stelle treten Gruppen. Bisherige Freigaben enden damit, gespeicherte Werte bleiben unverändert.
-- Erst ausführen, wenn die neue App online ist: Die alte braucht Tabelle und Funktion noch.

-- Zuerst „Herunterladen“ und „Löschen“, sonst fragten sie nach einer Tabelle, die es nicht mehr gibt. Lässt sich wie die ganze Datei gefahrlos wiederholen.
do $do$
begin
  execute regexp_replace(pg_get_functiondef('public.export_my_data()'::regprocedure), E',\\s*''shares'', \\(select [^\\n]* from public\\.shares t\\)', '');
  execute regexp_replace(pg_get_functiondef('public.delete_my_data()'::regprocedure), E'\\n\\s*-- Zuerst die Freigaben, danach die Werte\\.\\s*delete from public\\.shares [^\\n]*;', '');
  if pg_get_functiondef('public.export_my_data()'::regprocedure) || pg_get_functiondef('public.delete_my_data()'::regprocedure) like '%shares%' then
    raise exception 'Freigaben stehen noch in „Herunterladen“ oder „Löschen“';
  end if;
end;
$do$;

-- Zuerst die Regel an den Tageswerten, sie liest die Tabelle. Danach sieht dort jeder wieder nur eigene Zeilen, ohne Ausnahme.
drop policy if exists "freigegebene Zeilen beim Vergleich lesen" on public.daily_metrics;
drop function if exists public.shared_values(date, date);
drop table if exists public.shares;
