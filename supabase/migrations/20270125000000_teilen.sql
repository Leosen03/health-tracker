-- Aufgabe 6.5: Trainingspläne und Rezepte als Kopie mit einer Gruppe teilen.
-- Setzt 20270121000000_rezeptangaben.sql und 20270124000000_challenges.sql voraus und vor dem Veröffentlichen der App ausführen. Die Datei ergänzt nur, die laufende App stört sie nicht.

-- Ganz verschlossen wie die Gruppen, und es gelten deren Regeln: Die Person kommt aus current_person(), keine Antwort nennt die Kennung eines Kontos,
-- und gesperrt wird immer in der Reihenfolge Profile, Gruppe.
create table public.shared_items (
  -- Kommt aus der App, damit doppeltes Senden nichts doppelt teilt.
  id uuid primary key,
  group_id uuid not null,
  person_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('plan', 'recipe')),
  -- Der eigene Plan oder das eigene Rezept, aus dem die Kopie entstand. Verlässt die Datenbank nie.
  source uuid not null,
  name text not null check (char_length(name) between 1 and 100),
  -- Plan: {days, names}, dabei nennt „names“ nur eigene Übungen, die im Plan stehen. Rezept: {portions, meal, minutes, vegetarian, items}, ohne Foto.
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  shared_at timestamptz not null default now(),
  -- Noch einmal geteilt ersetzt die Kopie von vorher.
  unique (group_id, person_id, source),
  -- Mit dem Austritt aus der Gruppe endet auch das Teilen.
  foreign key (group_id, person_id) references public.group_members (group_id, person_id) on delete cascade
);
create index shared_items_person on public.shared_items (person_id);

alter table public.shared_items enable row level security;
revoke all on public.shared_items from public, anon, authenticated, service_role;

-- Alles, was in den Gruppen geteilt ist, denen man beigetreten ist, das neueste zuerst.
-- „copy“ ist die Kennung, die eine übernommene Kopie bei mir bekommt. Sie hängt nur von mir und dem Geteilten ab: So entsteht nie eine zweite,
-- und „taken“ stimmt wieder, sobald ich meine Kopie lösche.
create function public.my_shared_items() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'group', g.id, 'group_name', g.name, 'kind', s.kind, 'name', s.name, 'content', s.content, 'shared_at', s.shared_at,
    'by', jsonb_build_object('id', p.id, 'username', p.username, 'picture', p.picture, 'me', p.person_id = me.person_id),
    'copy', c.id,
    'taken', case s.kind
      when 'plan' then exists (select from public.training_plans t where t.id = c.id and t.person_id = me.person_id)
      else exists (select from public.recipes r where r.id = c.id and r.person_id = me.person_id) end,
    'may_delete', s.person_id = me.person_id
      or not exists (select from public.group_members o where o.group_id = g.id and (o.joined_at, o.slot) < (me.joined_at, me.slot))
  ) order by s.shared_at desc, s.id), '[]')
  from public.group_members me
  join public.groups g on g.id = me.group_id
  join public.shared_items s on s.group_id = g.id
  join public.profiles p on p.person_id = s.person_id
  cross join lateral (select overlay(overlay(md5(s.id::text || me.person_id::text) placing '4' from 13) placing '8' from 17)::uuid as id) c
  where me.person_id = (select public.current_person()) and me.joined_at is not null;
$$;

-- Teilt eine Kopie des eigenen Plans oder Rezepts, so wie es gerade gespeichert ist. Der Inhalt kommt nie aus dem Browser.
-- Antwort: shared, full (schon 20 in dieser Gruppe geteilt), missing (gibt es bei mir nicht) oder gone (nicht in dieser Gruppe).
create function public.share_item(p_id uuid, p_group uuid, p_kind text, p_source uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
  v_name text;
  v_content jsonb;
begin
  perform from public.profiles where person_id = v_me for key share;
  if not found then return 'gone'; end if;
  perform from public.groups where id = p_group for update;
  if not found then return 'gone'; end if;
  if not exists (select from public.group_members where group_id = p_group and person_id = v_me and joined_at is not null) then return 'gone'; end if;
  if exists (select from public.shared_items where id = p_id and (group_id, person_id, kind, source) = (p_group, v_me, p_kind, p_source)) then return 'shared'; end if;

  if p_kind = 'plan' then
    select t.name, jsonb_build_object('days', t.days, 'names', (
      select coalesce(jsonb_object_agg(e.key, e.name), '{}') from public.training_exercises e
      where e.person_id = v_me and exists (select from jsonb_path_query(t.days, '$[*].items[*].exercise') u where u #>> '{}' = e.key)
    )) into v_name, v_content from public.training_plans t where t.id = p_source and t.person_id = v_me;
  elsif p_kind = 'recipe' then
    select r.name, jsonb_build_object('portions', r.portions, 'meal', r.meal, 'minutes', r.minutes, 'vegetarian', r.vegetarian, 'items', i.list) into v_name, v_content
    from public.recipes r cross join lateral (
      select jsonb_agg(to_jsonb(x) - 'recipe_id' - 'id' - 'person_id' - 'position' order by x.position, x.id) as list from public.recipe_items x where x.recipe_id = r.id
    ) i where r.id = p_source and r.person_id = v_me and i.list is not null;
  end if;
  if v_content is null then return 'missing'; end if;
  if (select count(*) from public.shared_items where group_id = p_group and person_id = v_me and source <> p_source) >= 20 then return 'full'; end if;

  delete from public.shared_items where group_id = p_group and person_id = v_me and source = p_source;
  insert into public.shared_items (id, group_id, person_id, kind, source, name, content) values (p_id, p_group, v_me, p_kind, p_source, v_name, v_content);
  return 'shared';
exception
  -- Die eigenen Texte der Datenbank nennen die ganze Zeile, und das stünde dann im Protokoll.
  when check_violation or not_null_violation then raise exception 'Teilen abgelehnt' using errcode = 'check_violation';
  when unique_violation then raise exception 'Kennung vergeben' using errcode = 'unique_violation';
end;
$$;

-- Legt eine eigene Kopie an. Das Geteilte und das Original bleiben, wie sie sind. Eigene Übungen des Plans kommen mit, vorhandene behalten ihren Namen.
-- Antwort: taken (auch, wenn sie schon da war), full (schon 20 Pläne) oder gone (nicht mehr geteilt oder nicht in der Gruppe).
create function public.take_shared_item(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
  v_item jsonb;
  v_copy uuid;
begin
  perform from public.profiles where person_id = v_me for key share;
  select s into v_item from jsonb_array_elements(public.my_shared_items()) s where s ->> 'id' = p_id::text;
  if v_item is null then return 'gone'; end if;
  if (v_item ->> 'taken')::boolean then return 'taken'; end if;
  v_copy := (v_item ->> 'copy')::uuid;

  if v_item ->> 'kind' = 'plan' then
    if (select count(*) from public.training_plans where person_id = v_me) >= 20 then return 'full'; end if;
    -- Dieselbe Grenze wie beim Anlegen (MAX_OWN in training/eigene.ts). Schon vorhandene Übungen zählen nicht doppelt.
    if (select count(*) from (select key from public.training_exercises where person_id = v_me union select jsonb_object_keys(v_item #> '{content,names}')) e) > 200 then return 'exercises'; end if;
    insert into public.training_plans (id, person_id, name, days) values (v_copy, v_me, v_item ->> 'name', v_item #> '{content,days}') on conflict (id) do nothing;
    insert into public.training_exercises (person_id, key, name) select v_me, e.key, e.value from jsonb_each_text(v_item #> '{content,names}') e on conflict do nothing;
  else
    insert into public.recipes (id, person_id, name, portions, meal, minutes, vegetarian)
    select v_copy, v_me, v_item ->> 'name', r.portions, r.meal, r.minutes, r.vegetarian from jsonb_populate_record(null::public.recipes, v_item -> 'content') r on conflict (id) do nothing;
    -- Ein zweites Senden war schneller.
    if not found then return 'taken'; end if;
    insert into public.recipe_items (recipe_id, id, person_id, position, name, amount, unit, kcal, fat, saturated_fat, carbohydrates, sugars, fiber, protein, salt)
    select v_copy, gen_random_uuid(), v_me, i.position - 1, x.name, x.amount, x.unit, x.kcal, x.fat, x.saturated_fat, x.carbohydrates, x.sugars, x.fiber, x.protein, x.salt
    from jsonb_array_elements(v_item #> '{content,items}') with ordinality as i (item, position)
    cross join lateral jsonb_populate_record(null::public.recipe_items, i.item) x;
  end if;
  return 'taken';
end;
$$;

-- Zurückziehen kann, wer geteilt hat oder die Gruppe leitet. Übernommene Kopien bleiben. Die Antwort sagt, ob man das durfte.
create function public.withdraw_shared_item(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_group uuid := (select group_id from public.shared_items where id = p_id);
begin
  perform from public.groups where id = v_group for update;
  if not found then return false; end if;
  delete from public.shared_items where id = p_id
    and exists (select from jsonb_array_elements(public.my_shared_items()) s where s ->> 'id' = p_id::text and (s ->> 'may_delete')::boolean);
  return found;
end;
$$;

revoke execute on function public.my_shared_items(), public.share_item(uuid, uuid, text, uuid), public.take_shared_item(uuid), public.withdraw_shared_item(uuid) from public, anon, service_role;
grant execute on function public.my_shared_items(), public.share_item(uuid, uuid, text, uuid), public.take_shared_item(uuid), public.withdraw_shared_item(uuid) to authenticated;

-- Herunterladen ergänzen: nur, was man selbst geteilt hat. Löschen braucht nichts Neues, mit dem Profil verschwindet auch das Geteilte.
-- Der Block lässt sich gefahrlos wiederholen. Er braucht den aus 20270114000000 und bricht ohne ihn ab.
do $do$
declare
  v_old text := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new text := replace(v_old, $a$    'groups', ($a$, $b$    'shared_items', (select coalesce(jsonb_agg(s - 'by' - 'copy' - 'taken' - 'may_delete'), '[]') from jsonb_array_elements(public.my_shared_items()) s where (s #>> '{by,me}')::boolean),
    'groups', ($b$);
begin
  if v_old not like '%my_shared_items()%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für shared_items fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
