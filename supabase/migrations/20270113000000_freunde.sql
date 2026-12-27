-- Stufe 6, Block A: Profil und Freunde (6.7 bis 6.9), siehe tasks/plan-freunde-gruppen.md.
-- Vor dem Veröffentlichen der App ausführen, sonst lassen sich „Profil“ und „Freunde“ nicht laden. Die Datei ergänzt nur, die laufende App stört sie nicht.

-- Die Tabellen hier sind für angemeldete Personen ganz verschlossen. Lesen und Ändern geht nur über die Funktionen unten.
-- Sie laufen mit den Rechten ihres Besitzers, an den Zugriffsregeln vorbei. Deshalb gilt für jede: Die Person kommt aus current_person(),
-- nie aus einer Angabe, und jedes Feld der Antwort ist einzeln genannt. Welche Funktionen das dürfen, prüft tests/unit/zugriffsrechte.test.ts.

create table public.profiles (
  person_id uuid primary key,
  -- Damit nennen andere diese Person. Die Kennung des Kontos erfährt niemand.
  id uuid not null unique default gen_random_uuid(),
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now(),
  -- Kennung und Inhalt des Bildes. Der Server verschlüsselt es vorher, die Kennung ist dabei mit abgesichert. Jedes neue Bild bekommt eine neue.
  picture uuid unique,
  picture_content text check (octet_length(picture_content) <= 140000),
  check ((picture is null) = (picture_content is null))
);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated, service_role;
-- Der Server braucht die Tabelle nur für die Sicherung.
grant select, insert on public.profiles to service_role;

-- Eine Zeile je Paar, die kleinere Kennung immer zuerst: So gibt es jedes Paar nur einmal, auch wenn beide gleichzeitig fragen.
-- Verschwindet ein Profil, verschwinden seine Freundschaften mit. In die Sicherung kommen sie nicht, deshalb hat auch der Server keine Rechte.
create table public.friendships (
  person_a uuid not null references public.profiles on delete cascade,
  person_b uuid not null references public.profiles on delete cascade,
  requested_by uuid not null,
  created_at timestamptz not null default now(),
  -- Fehlt, solange die andere Person nicht zugestimmt hat.
  accepted_at timestamptz,
  primary key (person_a, person_b),
  check (person_a < person_b),
  check (requested_by in (person_a, person_b))
);
create index friendships_person_b on public.friendships (person_b);

alter table public.friendships enable row level security;
revoke all on public.friendships from public, anon, authenticated, service_role;

-- Alles für die Seiten „Profil“ und „Freunde“ in einer Antwort: man selbst, Freunde, Anfragen an mich und Anfragen von mir.
create function public.my_circle() returns jsonb
language sql stable security definer set search_path = '' as $$
  with others as (
    select case when f.accepted_at is not null then 'friends' when f.requested_by = public.current_person() then 'outgoing' else 'incoming' end as list,
      jsonb_build_object('id', p.id, 'username', p.username, 'picture', p.picture, 'since', coalesce(f.accepted_at, f.created_at)) as entry, p.username
    from public.friendships f
    join public.profiles p on p.person_id = case when f.person_a = public.current_person() then f.person_b else f.person_a end
    where public.current_person() in (f.person_a, f.person_b)
  )
  select jsonb_build_object(
    'profile', (select jsonb_build_object('id', p.id, 'username', p.username, 'picture', p.picture, 'created_at', p.created_at) from public.profiles p where p.person_id = public.current_person()),
    'friends', (select coalesce(jsonb_agg(entry order by username collate "C"), '[]') from others where list = 'friends'),
    'incoming', (select coalesce(jsonb_agg(entry order by username collate "C"), '[]') from others where list = 'incoming'),
    'outgoing', (select coalesce(jsonb_agg(entry order by username collate "C"), '[]') from others where list = 'outgoing')
  );
$$;

-- Wählt oder ändert den Benutzernamen. Vergebene und ungültige Namen lehnt die Tabelle ab.
-- Ohne Namen gibt es kein Profil: null entfernt es, das braucht delete_my_data().
create function public.set_username(p_username text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_username is null then
    delete from public.profiles where person_id = public.current_person();
  else
    insert into public.profiles (person_id, username) values (public.current_person(), p_username)
    on conflict (person_id) do update set username = excluded.username;
  end if;
exception
  -- Die eigenen Texte der Datenbank nennen den Namen oder die ganze Zeile, und das stünde dann im Protokoll.
  when unique_violation then raise exception 'Name vergeben' using errcode = 'unique_violation';
  when check_violation then raise exception 'Name abgelehnt' using errcode = 'check_violation';
end;
$$;

-- Speichert ein verschlüsseltes Bild oder entfernt es mit null. Die Antwort sagt, ob es ein Profil dafür gibt.
create function public.set_picture(p_picture uuid, p_content text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set picture = p_picture, picture_content = p_content where person_id = public.current_person();
  return found;
exception when unique_violation or check_violation then
  raise exception 'Bild abgelehnt' using errcode = 'check_violation'; -- eigener Text aus demselben Grund wie oben
end;
$$;

-- Der verschlüsselte Inhalt eines Bildes: das eigene, das von Freunden und bei offener Anfrage, geprüft bei jedem Abruf. Wer es nicht sehen darf, bekommt dasselbe wie bei einer erfundenen Kennung.
create function public.picture_of(p_picture uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.picture_content from public.profiles p where p.picture = p_picture and (
    p.person_id = public.current_person()
    or exists (select from public.friendships f where f.person_a = least(p.person_id, public.current_person()) and f.person_b = greatest(p.person_id, public.current_person()))
  );
$$;

-- Bis zu fünf Namen, die so beginnen. Verraten werden nur Name und öffentliche Kennung.
-- starts_with statt like: Der Unterstrich stünde dort für ein beliebiges Zeichen.
create function public.search_people(p_text text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'username', f.username) order by f.username collate "C"), '[]') from (
    select p.id, p.username from public.profiles p
    where p_text ~ '^[a-z0-9_]{3,20}$' and starts_with(p.username, p_text) and p.person_id <> public.current_person()
    order by p.username collate "C" limit 5
  ) f;
$$;

-- Fragt eine Freundschaft an. Hat die andere Person schon gefragt, ist das die Zusage.
-- Antwort: asked, friends, full (20 offene eigene Anfragen), gone (Person gibt es nicht mehr), no_name (selbst noch kein Profil).
create function public.request_friend(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
  v_other uuid;
  v_accepted timestamptz;
begin
  -- Eigene Anfragen kommen so nacheinander dran, sonst überschritten zwei gleichzeitige die Grenze.
  perform from public.profiles where person_id = v_me for no key update;
  if not found then return 'no_name'; end if;
  select person_id into v_other from public.profiles where id = p_id and person_id <> v_me;
  if not found then return 'gone'; end if;

  begin
    insert into public.friendships as f (person_a, person_b, requested_by) values (least(v_me, v_other), greatest(v_me, v_other), v_me)
    on conflict (person_a, person_b) do update set accepted_at = coalesce(f.accepted_at, case when f.requested_by <> v_me then now() end)
    returning f.accepted_at into v_accepted;
  exception when foreign_key_violation then
    -- Die Person löscht gerade ihre Daten. Die Meldung von Postgres nennte die Kennung ihres Kontos.
    return 'gone';
  end;
  if v_accepted is not null then return 'friends'; end if;

  -- Gezählt wird nach dem Eintragen: Davor könnte die andere Person ihre Anfrage noch zurückziehen, und aus der Zusage würde eine 21. Anfrage.
  if (select count(*) from public.friendships where requested_by = v_me and accepted_at is null) > 20 then
    delete from public.friendships where person_a = least(v_me, v_other) and person_b = greatest(v_me, v_other);
    return 'full';
  end if;
  return 'asked';
end;
$$;

-- Nimmt eine Anfrage an oder lehnt sie ab. Die Antwort sagt, ob es danach so ist wie gewünscht:
-- false, wenn die Anfrage inzwischen zurückgezogen ist, ein anderes Gerät sie schon angenommen hat oder man selbst neu gefragt hat.
create function public.answer_friend(p_id uuid, p_accept boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
  v_other uuid := (select person_id from public.profiles where id = p_id);
begin
  if p_accept then
    update public.friendships set accepted_at = now()
    where person_a = least(v_me, v_other) and person_b = greatest(v_me, v_other) and requested_by = v_other and accepted_at is null;
    return exists (select from public.friendships where person_a = least(v_me, v_other) and person_b = greatest(v_me, v_other) and accepted_at is not null);
  end if;
  delete from public.friendships
  where person_a = least(v_me, v_other) and person_b = greatest(v_me, v_other) and requested_by = v_other and accepted_at is null;
  return not exists (select from public.friendships where person_a = least(v_me, v_other) and person_b = greatest(v_me, v_other));
end;
$$;

-- Beendet eine Freundschaft oder zieht die eigene Anfrage zurück. Eine Anfrage der anderen Person bleibt stehen.
create function public.remove_friend(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.friendships f using public.profiles p
  where p.id = p_id and f.person_a = least(p.person_id, public.current_person()) and f.person_b = greatest(p.person_id, public.current_person())
    and (f.accepted_at is not null or f.requested_by = public.current_person());
$$;

revoke execute on function public.my_circle(), public.set_username(text), public.set_picture(uuid, text), public.picture_of(uuid),
  public.search_people(text), public.request_friend(uuid), public.answer_friend(uuid, boolean), public.remove_friend(uuid) from public, anon, service_role;
grant execute on function public.my_circle(), public.set_username(text), public.set_picture(uuid, text), public.picture_of(uuid),
  public.search_people(text), public.request_friend(uuid), public.answer_friend(uuid, boolean), public.remove_friend(uuid) to authenticated;

-- Herunterladen und Löschen ergänzen, ohne den Rest zu überschreiben, wie in 20270110000000. Der Block lässt sich gefahrlos wiederholen.
-- Beide Funktionen behalten die Rechte der angemeldeten Person: Sie filtern nicht selbst und gäben sonst die Daten aller heraus.
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new := replace(v_old, $a$    'settings', ($a$, $b$    'profiles', (select coalesce(jsonb_agg(t || jsonb_build_object('picture_content', public.picture_of((t ->> 'picture')::uuid))), '[]')
      from jsonb_path_query(public.my_circle(), '$.profile ? (@ != null)') t),
    'friendships', (select coalesce(jsonb_agg(t - 'picture' || jsonb_build_object('status', s.status) order by s.position, t ->> 'username'), '[]')
      from (select public.my_circle() as circle) c, unnest(array['friends', 'incoming', 'outgoing']) with ordinality s (status, position), jsonb_array_elements(c.circle -> s.status) t),
    'settings', ($b$);
  if v_old not like '%public.my_circle()%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für profiles fehlt'; end if;
    execute v_new;
  end if;

  v_old := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  v_new := replace(v_old, $a$  delete from public.settings $a$, $b$  perform public.set_username(null);
  delete from public.settings $b$);
  if v_old not like '%public.set_username(null)%' then
    if v_new = v_old then raise exception 'delete_my_data: Stelle für profiles fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
