-- Aufgabe U14: Ein Foto je Rezept. Setzt 20270118000000_grenzen.sql voraus und vor dem Veröffentlichen der App ausführen.
-- Die Datei ergänzt nur und lässt sich gefahrlos wiederholen, die laufende App stört sie nicht.
-- Vor oder nach 20270124000000_challenges.sql ist egal. Wer 20270118000000_grenzen.sql wiederholt, führt danach auch diese noch einmal aus.

do $do$
begin
  if to_regprocedure('public.limit_photos()') is null then raise exception 'Zuerst 20270118000000_grenzen.sql ausführen'; end if;
end;
$do$;

-- Der Server verschlüsselt das Foto vorher, die Datenbank kennt den Schlüssel nicht.
create table if not exists public.recipe_photos (
  recipe_id uuid not null,
  -- Jedes Foto hat seine eigene Kennung. Sie steht in seiner Adresse und sichert den Inhalt mit ab.
  id uuid not null unique,
  person_id uuid not null default public.current_person() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Die App nimmt höchstens 900 000 Byte an. Verschlüsselt und als Base64 sind das 1 200 040 Zeichen.
  content text not null check (char_length(content) between 1 and 1250000),
  -- Hauptschlüssel ist das Rezept: So gibt es höchstens ein Foto, und beim Zurückspielen einer Sicherung bleibt ein neueres liegen, statt sie abzubrechen.
  -- Mit der Person, sonst verriete der Fehler beim Einfügen, ob ein fremdes Rezept schon ein Foto hat.
  primary key (recipe_id, person_id),
  -- Mit der Person: Ein Foto kann nie an das Rezept des anderen geraten.
  foreign key (recipe_id, person_id) references public.recipes (id, person_id) on update cascade on delete cascade
);
create index if not exists recipe_photos_person on public.recipe_photos (person_id);

alter table public.recipe_photos enable row level security;
revoke all on public.recipe_photos from public, anon, authenticated, service_role;
-- Der Server liest und schreibt nur für die Sicherung.
grant select, insert on public.recipe_photos to service_role;
-- Die Person fehlt in der Liste: Sie lässt sich nicht mitschicken. Ändern gibt es nicht, ein neues Foto ersetzt die Zeile.
grant select, delete, insert (recipe_id, id, content) on public.recipe_photos to authenticated;

drop policy if exists "eigene Zeilen lesen" on public.recipe_photos;
create policy "eigene Zeilen lesen" on public.recipe_photos for select to authenticated using (person_id = (select public.current_person()));
drop policy if exists "eigene Zeilen anlegen" on public.recipe_photos;
create policy "eigene Zeilen anlegen" on public.recipe_photos for insert to authenticated with check (person_id = (select public.current_person()));
drop policy if exists "eigene Zeilen löschen" on public.recipe_photos;
create policy "eigene Zeilen löschen" on public.recipe_photos for delete to authenticated using (person_id = (select public.current_person()));

-- Speichert oder ersetzt das Foto in einem Schritt: Scheitert das neue, bleibt das alte. Das alte geht zuerst, deshalb zählt es nicht gegen den Platz.
-- Die Sperre auf dem Rezept lässt gleichzeitige Aufrufe nacheinander dran. Die Funktion hat nur die Rechte der Person, es gelten alle Zugriffsregeln.
-- Antwort: false, wenn es das Rezept bei dieser Person nicht gibt.
create or replace function public.save_recipe_photo(p_recipe uuid, p_id uuid, p_content text) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform from public.recipes where id = p_recipe for update;
  if not found then return false; end if;
  delete from public.recipe_photos where recipe_id = p_recipe;
  insert into public.recipe_photos (recipe_id, id, content) values (p_recipe, p_id, p_content);
  return true;
end;
$$;
revoke execute on function public.save_recipe_photo(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.save_recipe_photo(uuid, uuid, text) to authenticated;

-- Die 20 MB aus 20270118000000 gelten für beide Fotoarten zusammen, mit derselben Sperre.
do $do$
declare
  v_old text := pg_get_functiondef('public.limit_photos()'::regprocedure);
  v_new text := replace(v_old, $a$(select sum(octet_length(content)) from public.weight_photos where person_id = new.person_id)$a$,
    $b$(select sum(size) from (
      select octet_length(content) as size from public.weight_photos where person_id = new.person_id
      union all select octet_length(content) from public.recipe_photos where person_id = new.person_id
    ) photos)$b$);
begin
  if v_old not like '%public.recipe_photos%' then
    if v_new = v_old then raise exception 'limit_photos: Stelle für recipe_photos fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
drop trigger if exists limit_photos on public.recipe_photos;
create trigger limit_photos after insert on public.recipe_photos for each row execute function public.limit_photos();

-- Herunterladen und Löschen ergänzen, wie in 20270110000000_trainings.sql.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new := replace(v_old, $a$    'nutrition_goals', ($a$, $b$    'recipe_photos', (select coalesce(jsonb_agg(to_jsonb(t) - 'person_id' order by t.created_at, t.recipe_id), '[]') from public.recipe_photos t),
    'nutrition_goals', ($b$);
  if v_old not like '%public.recipe_photos%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für recipe_photos fehlt'; end if;
    execute v_new;
  end if;

  v_old := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  -- Nach den Rezepten: save_recipe_photo sperrt auch zuerst das Rezept. Andersherum könnten beide gegenseitig aufeinander warten.
  v_new := replace(v_old, $a$  delete from public.shopping_items $a$, $b$  delete from public.recipe_photos where person_id = (select public.current_person());
  delete from public.shopping_items $b$);
  if v_old not like '%public.recipe_photos%' then
    if v_new = v_old then raise exception 'delete_my_data: Stelle für recipe_photos fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
