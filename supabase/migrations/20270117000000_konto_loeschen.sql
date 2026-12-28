-- Aufgabe 6.15: Jede Person kann ihr Konto vollständig löschen. Danach steht in der Datenbank keine Zeile mehr von ihr,
-- und mit ihrem Zugriffstoken, das noch bis zu einer Stunde gilt, lässt sich nichts mehr lesen oder speichern.
-- Setzt 20270116000000_zugang.sql voraus. Läuft vor oder nach dem Veröffentlichen der App und lässt sich gefahrlos wiederholen.
-- Gibt es Zeilen, zu denen kein Konto gehört, bricht die Datei ab und nennt die Tabellen. Geändert oder gelöscht ist dann nichts.

-- Jede Zeile hängt am Konto ihrer Person: Ohne Konto nimmt die Datenbank nichts an, auch nicht vom Server, und mit dem Konto verschwindet alles.
-- Nur so bleibt auch dann nichts übrig, wenn beim Löschen gerade noch gespeichert wird. Mitglieder von Gruppen hängen schon am Profil.
do $do$
declare
  v_table text;
  v_orphaned boolean;
  v_failed text[] := '{}';
begin
  if to_regclass('public.consents') is null then raise exception 'Zuerst 20270116000000_zugang.sql ausführen'; end if;
  -- Das braucht delete_my_account() unten. Fehlt es, soll es jetzt auffallen und nicht erst, wenn jemand sein Konto löschen will.
  foreach v_table in array array['auth.users', 'auth.refresh_tokens', 'auth.flow_state', 'auth.audit_log_entries'] loop
    if row_security_active(v_table) or not has_table_privilege(v_table, 'select') or not has_table_privilege(v_table, 'delete') then
      raise exception 'Kein Recht zum Löschen in %', v_table;
    end if;
  end loop;

  -- Übertragungen und Löschen beginnen mit dieser Tabelle, die Datei auch. So warten sie nie gegenseitig aufeinander.
  lock table public.ingest_keys in access exclusive mode;
  for v_table in
    select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'person_id'
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and not exists (select from pg_constraint f where f.conrelid = c.oid and f.contype = 'f' and f.conkey = array[a.attnum])
    -- Aus demselben Grund Gewohnheiten vor ihren Haken und Rezepte vor ihren Zutaten.
    order by exists (select from pg_constraint f where f.conrelid = c.oid and f.contype = 'f'), c.relname
  loop
    execute format('select exists (select from public.%I t where not exists (select from auth.users u where u.id = t.person_id))', v_table) into v_orphaned;
    if v_orphaned then
      v_failed := v_failed || v_table;
    else
      execute format('alter table public.%I add foreign key (person_id) references auth.users (id) on delete cascade', v_table);
    end if;
  end loop;
  if v_failed <> '{}' then raise exception 'Zeilen ohne Konto in: %', array_to_string(v_failed, ', '); end if;
end;
$do$;

-- Wer angemeldet ist, solange es das Konto noch gibt. Braucht die Rechte des Besitzers, weil Angemeldete auth.users nicht lesen dürfen.
-- In Abfragen immer als (select public.current_person()), sonst sieht Postgres für jede Zeile neu bei den Konten nach.
create or replace function public.current_person() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where id = auth.uid();
$$;

-- Löscht alles, was zur angemeldeten Person gespeichert ist, und dann ihr Konto. Ganz oder gar nicht.
-- Gibt es das Konto nicht mehr, passiert nichts. Das ist kein Fehler: Ging beim ersten Mal nur die Antwort verloren, ist das Ziel erreicht.
-- Braucht die Rechte des Besitzers, weil Angemeldete im Schema auth nichts löschen dürfen.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_person uuid := public.current_person();
  v_email text;
begin
  if v_person is null then return; end if;
  -- Sperrt in derselben Reihenfolge wie Übertragungen und Gruppen. Was danach noch gespeichert wird, verschwindet mit dem Konto.
  perform public.delete_my_data();
  delete from auth.users where id = v_person returning email into v_email;
  -- Diese drei hängen bei Supabase nicht am Konto. Sie kommen danach dran: Eine Anmeldung im selben Moment ist jetzt entweder fertig oder gescheitert.
  delete from auth.refresh_tokens where user_id = v_person::text;
  -- Die ganze Zeile als Text, weil je nach Stand von Supabase mehr als eine Spalte eine Person nennt.
  delete from auth.flow_state t where strpos(t::text, v_person::text) > 0;
  -- Auch, wenn der Server gehandelt hat. Dann steht die Person in „traits“.
  delete from auth.audit_log_entries where strpos(payload::text, v_person::text) > 0
    or payload ->> 'actor_username' = v_email or payload -> 'traits' ->> 'user_email' = v_email;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon, service_role;
grant execute on function public.delete_my_account() to authenticated;

-- Ältere Funktionen rufen current_person() in Abfragen noch ohne select auf. Das ändert nur, wie oft nachgesehen wird, sonst nichts.
-- Legt eine ältere Datei so eine Funktion noch einmal neu an, danach diesen Block wiederholen.
do $do$
declare
  v_bare constant text := '(?<!\(select |:= )public\.current_person\(\)'; -- Nach „:=“ läuft sie ohnehin nur einmal.
  v_function oid;
begin
  for v_function in select oid from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~ v_bare loop
    execute regexp_replace(pg_get_functiondef(v_function), v_bare, '(select public.current_person())', 'g');
  end loop;
end;
$do$;
