-- Aufgabe 6.4: Challenges in Gruppen, gegeneinander und zusammen.
-- Setzt 20270118000000_grenzen.sql voraus und vor dem Veröffentlichen der App ausführen. Die Datei ergänzt nur, die laufende App stört sie nicht.

-- Ganz verschlossen wie die Gruppen, und es gelten deren Regeln: Die Person kommt aus current_person(), keine Antwort nennt die Kennung eines Kontos,
-- und gesperrt wird immer in der Reihenfolge Profile, Gruppe, Mitglieder.
create table public.challenges (
  -- Kommt aus der App, damit doppeltes Senden keine zweite Challenge anlegt.
  id uuid primary key,
  group_id uuid not null references public.groups on delete cascade,
  kind text not null check (kind in ('race', 'together')),
  metric text not null,
  start_day date not null,
  days smallint not null check (days in (7, 14, 30)),
  -- Schritte, Minuten Schlaf oder Tage im Gym. Beim Rennen für jede Person, sonst für alle zusammen.
  goal integer not null check (goal between 1 and 10000000),
  -- Fehlt, wenn es das Profil nicht mehr gibt.
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (id, group_id),
  -- Beim Schlaf gibt es keine Rangliste, so steht es in SPEC-freunde-gruppen.md.
  check (metric in ('steps', 'gym') or (metric = 'sleep_minutes' and kind = 'together'))
);
create index challenges_group on public.challenges (group_id);
create index challenges_creator on public.challenges (created_by);

-- Wer mitmacht. Nur diese Personen zeigen ihre Summe, und nur sie sehen die der anderen. Mit dem Austritt aus der Gruppe endet auch die Teilnahme.
create table public.challenge_people (
  challenge_id uuid not null,
  group_id uuid not null,
  person_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, person_id),
  foreign key (challenge_id, group_id) references public.challenges (id, group_id) on delete cascade,
  foreign key (group_id, person_id) references public.group_members (group_id, person_id) on delete cascade
);
create index challenge_people_member on public.challenge_people (group_id, person_id);
create index challenge_people_person on public.challenge_people (person_id);

alter table public.challenges enable row level security;
alter table public.challenge_people enable row level security;
revoke all on public.challenges, public.challenge_people from public, anon, authenticated, service_role;

-- Alle Challenges der Gruppen, denen man beigetreten ist, die neueste zuerst. Summen stehen nur dort, wo man selbst mitmacht.
-- Gezählt wird ab dem Starttag, auch für alle, die später einsteigen. Eine Quelle je Tag, im selben Rang wie in compare_group().
-- „value“ ist null, solange es nichts zu zählen gibt. Schritte sind auf 100 gerundet, Schlaf auf 5 Minuten.
-- Was jemand an der App vorbei speichert, darf hier keinen Fehler auslösen, deshalb hat jeder Tag eine Obergrenze.
create function public.my_challenges() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'group', g.id, 'group_name', g.name, 'kind', c.kind, 'metric', c.metric, 'start', c.start_day, 'days', c.days, 'goal', c.goal,
    'joined', i.joined,
    'may_delete', c.created_by is not distinct from me.person_id
      or not exists (select from public.group_members o where o.group_id = g.id and (o.joined_at, o.slot) < (me.joined_at, me.slot)),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'picture', p.picture, 'me', p.person_id = me.person_id)
        || case when i.joined then jsonb_build_object('value', case c.metric
          when 'gym' then (
            select nullif(count(distinct d.day), 0) from (
              select (w.started_at at time zone w.time_zone)::date as day from public.workouts w
              where w.person_id = p.person_id and w.started_at <= now() and (w.program = 'gym' or (w.program = 'eigen' and w.sets @? '$[*].weight ? (@ > 0)'))
            ) d where d.day between c.start_day and least(t.today, c.start_day + c.days - 1)
          )
          else (
            select round(sum(d.value) / k.step) * k.step from (
              select distinct on (v.day) least(v.value, k.most)::numeric as value from public.daily_metrics v
              where v.person_id = p.person_id and v.metric = c.metric and v.day between c.start_day and least(t.today, c.start_day + c.days - 1)
              order by v.day, array_position(array['manual', 'apple', 'garmin'], v.source)
            ) d
          )
        end) else '{}' end order by a.joined_at, p.username collate "C"), '[]')
      from public.challenge_people a join public.profiles p on p.person_id = a.person_id
      where a.challenge_id = c.id
    )
  ) order by c.start_day desc, c.created_at desc, c.id), '[]')
  from public.group_members me
  join public.groups g on g.id = me.group_id
  join public.challenges c on c.group_id = g.id
  cross join (select (now() at time zone 'Europe/Berlin')::date as today) t
  cross join lateral (select case c.metric when 'steps' then 100 else 5 end as step, case c.metric when 'steps' then 200000 else 1440 end as most) k
  cross join lateral (select exists (select from public.challenge_people x where x.challenge_id = c.id and x.person_id = me.person_id) as joined) i
  where me.person_id = (select public.current_person()) and me.joined_at is not null;
$$;

-- Startet heute und macht selbst mit. Antwort: created, full (schon drei laufende in dieser Gruppe) oder gone (nicht in dieser Gruppe).
-- Dieselbe Kennung mit denselben Angaben war doppeltes Senden: ebenfalls created, ohne etwas zu ändern.
create function public.create_challenge(p_id uuid, p_group uuid, p_kind text, p_metric text, p_days integer, p_goal integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
  v_today date := (now() at time zone 'Europe/Berlin')::date;
begin
  perform from public.profiles where person_id = v_me for key share;
  if not found then return 'gone'; end if;
  perform from public.groups where id = p_group for update;
  if not found then return 'gone'; end if;
  if not exists (select from public.group_members where group_id = p_group and person_id = v_me and joined_at is not null) then return 'gone'; end if;

  if exists (select from public.challenges where id = p_id and created_by = v_me
    and (group_id, kind, metric, days, goal) = (p_group, p_kind, p_metric, p_days, p_goal)) then return 'created'; end if;
  -- Nur was die Gruppe ohnehin vergleicht.
  if not exists (select from public.groups where id = p_group and p_metric = any (metrics)) then
    raise exception 'Messwert fehlt in der Gruppe' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.challenges where group_id = p_group and start_day + days > v_today) >= 3 then return 'full'; end if;

  insert into public.challenges (id, group_id, kind, metric, start_day, days, goal, created_by) values (p_id, p_group, p_kind, p_metric, v_today, p_days, p_goal, v_me);
  insert into public.challenge_people (challenge_id, group_id, person_id) values (p_id, p_group, v_me);
  return 'created';
exception
  -- Die eigenen Texte der Datenbank nennen die ganze Zeile, und das stünde dann im Protokoll.
  when check_violation or not_null_violation then raise exception 'Challenge abgelehnt' using errcode = 'check_violation';
  when unique_violation then raise exception 'Kennung vergeben' using errcode = 'unique_violation';
end;
$$;

-- Steigt ein oder aus. Einsteigen geht nur, solange die Challenge läuft, aussteigen immer.
-- „p_metric“ ist der Messwert, dem die Person zugestimmt hat. Sonst ließe sich ihr unter derselben Kennung ein anderer unterschieben.
-- Die Antwort sagt, ob es danach so ist wie gewünscht. Wer nicht in der Gruppe ist, bekommt immer false.
create function public.join_challenge(p_challenge uuid, p_join boolean, p_metric text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
  v_group uuid := (select group_id from public.challenges where id = p_challenge);
begin
  perform from public.profiles where person_id = v_me for key share;
  perform from public.groups where id = v_group for update;
  if not found then return false; end if;
  if not exists (select from public.group_members where group_id = v_group and person_id = v_me and joined_at is not null) then return false; end if;

  if p_join then
    insert into public.challenge_people (challenge_id, group_id, person_id)
    select id, group_id, v_me from public.challenges where id = p_challenge and metric = p_metric and start_day + days > (now() at time zone 'Europe/Berlin')::date
    on conflict do nothing;
    return exists (select from public.challenge_people where challenge_id = p_challenge and person_id = v_me);
  elsif not p_join then
    delete from public.challenge_people where challenge_id = p_challenge and person_id = v_me;
    return exists (select from public.challenges where id = p_challenge);
  end if;
  return false;
end;
$$;

-- Löschen kann, wer die Challenge gestartet hat oder die Gruppe leitet. Die Antwort sagt, ob man das durfte.
create function public.delete_challenge(p_challenge uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_group uuid := (select group_id from public.challenges where id = p_challenge);
begin
  perform from public.groups where id = v_group for update;
  if not found then return false; end if;
  delete from public.challenges where id = p_challenge
    and exists (select from jsonb_array_elements(public.my_challenges()) c where c ->> 'id' = p_challenge::text and (c ->> 'may_delete')::boolean);
  return found;
end;
$$;

revoke execute on function public.my_challenges(), public.create_challenge(uuid, uuid, text, text, integer, integer),
  public.join_challenge(uuid, boolean, text), public.delete_challenge(uuid) from public, anon, service_role;
grant execute on function public.my_challenges(), public.create_challenge(uuid, uuid, text, text, integer, integer),
  public.join_challenge(uuid, boolean, text), public.delete_challenge(uuid) to authenticated;

-- Herunterladen ergänzen: die Challenges der eigenen Gruppen, davon nur die eigene Summe. Löschen braucht nichts Neues, mit dem Profil verschwindet die Teilnahme.
-- Der Block lässt sich gefahrlos wiederholen. Er braucht den aus 20270114000000 und bricht ohne ihn ab.
do $do$
declare
  v_old text := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new text := replace(v_old, $a$    'groups', ($a$, $b$    'challenges', (select coalesce(jsonb_agg(c - 'people' - 'may_delete' || jsonb_build_object(
        'value', (select p -> 'value' from jsonb_array_elements(c -> 'people') p where (p ->> 'me')::boolean))), '[]') from jsonb_array_elements(public.my_challenges()) c),
    'groups', ($b$);
begin
  if v_old not like '%my_challenges()%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für challenges fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
