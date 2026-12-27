-- Stufe 6, Block B: Gruppen (6.10) und ihr Vergleich (6.12), siehe tasks/plan-freunde-gruppen.md.
-- Nach 20270113000000_freunde.sql und vor dem Veröffentlichen der App ausführen. Die Datei ergänzt nur, die laufende App stört sie nicht.

-- Auch diese Tabellen sind ganz verschlossen, und für jede Funktion gelten die Regeln aus 20270113000000: Die Person kommt aus current_person(),
-- jedes Feld der Antwort ist einzeln genannt, und weder Antwort noch Meldung nennt die Kennung eines Kontos.
-- Gesperrt wird immer in dieser Reihenfolge: Profile, Gruppe, Mitglieder. Sonst warteten zwei Aufrufe gegenseitig aufeinander, und Postgres bräche einen ab.
-- Was jemand darf, prüfen die Funktionen erst, wenn die Gruppe gesperrt ist. Davor könnte es sich noch ändern.
-- Gibt es sie beim Sperren nicht, ist Schluss: Entstünde sie gleich danach, liefe der Rest ohne Sperre, und zwei gleichzeitige Einladungen stießen zusammen.

create table public.groups (
  -- Kommt aus der App, damit doppeltes Senden keine zweite Gruppe anlegt.
  id uuid primary key,
  -- Den Namen lesen auch andere. Deshalb steht am Rand nichts, was trim() in der App entfernt, und Steuerzeichen fehlen ganz, auch die für die Schreibrichtung.
  -- Mindestens ein Zeichen ist zu sehen. Unsichtbar sind außer Leerraum die Zeichen, die Unicode „Default_Ignorable_Code_Point“ nennt, und das leere Braille-Zeichen.
  name text not null check (char_length(name) between 1 and 40
    and name !~ '^[ \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000\ufeff]|[ \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000\ufeff]$'
    and name !~ '[\u0001-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]'
    and name ~ '[^ \u00a0\u00ad\u034f\u115f\u1160\u1680\u17b4\u17b5\u180b-\u180f\u2000-\u200d\u202f\u205f-\u206f\u2800\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufff8\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff]'),
  -- Das teilen alle Mitglieder. Zum Ändern gibt es weder Funktion noch Recht: Wer beitritt, hat genau dieser Liste zugestimmt.
  -- Der Vergleich erlaubt nur bekannte Messwerte, jeden einmal und in dieser Reihenfolge.
  metrics text[] not null check (cardinality(metrics) > 0 and metrics = array_remove(array[
    case when 'steps' = any (metrics) then 'steps' end,
    case when 'sleep_minutes' = any (metrics) then 'sleep_minutes' end,
    case when 'resting_hr' = any (metrics) then 'resting_hr' end,
    case when 'hrv_sdnn' = any (metrics) then 'hrv_sdnn' end,
    case when 'hrv_garmin' = any (metrics) then 'hrv_garmin' end,
    case when 'weight' = any (metrics) then 'weight' end,
    case when 'gym' = any (metrics) then 'gym' end
  ], null)),
  created_at timestamptz not null default now()
);

-- Eine Zeile je Person, von der Einladung an. Jede Gruppe hat vier Plätze, und jeder ist nur einmal zu vergeben: Eine fünfte Person passt nie hinein.
create table public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  person_id uuid not null references public.profiles on delete cascade,
  slot smallint not null check (slot between 1 and 4),
  -- Fehlt bei der Person, die erstellt hat, und wenn es das Profil nicht mehr gibt.
  invited_by uuid references public.profiles on delete set null,
  invited_at timestamptz not null default now(),
  -- Fehlt bis zur Zusage. Wer am frühesten beigetreten ist, leitet. Das steht in keiner Spalte, so geht die Leitung beim Austritt von selbst über.
  joined_at timestamptz,
  primary key (group_id, person_id),
  unique (group_id, slot)
);
create index group_members_person on public.group_members (person_id);

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
revoke all on public.groups, public.group_members from public, anon, authenticated, service_role;

-- Ohne beigetretenes Mitglied verschwindet die Gruppe samt offener Einladungen, auch wenn das letzte sein Profil gelöscht hat.
-- Erst sperren, dann prüfen: Gehen die letzten beiden gleichzeitig, sähe sonst jeder den anderen noch, und die Gruppe bliebe leer stehen.
create function public.drop_empty_group() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform from public.groups where id = old.group_id for update;
  if not found then return null; end if;
  if not exists (select from public.group_members where group_id = old.group_id and joined_at is not null) then
    delete from public.groups where id = old.group_id;
  end if;
  return null;
end;
$$;
create trigger drop_empty_group after delete on public.group_members for each row execute function public.drop_empty_group();

-- Bisher eigenes Profil, Freunde und Anfragen. Neu sind die Gruppen, in denen man ist, und die offenen Einladungen an einen selbst.
-- Wer eingeladen ist, erfährt von den übrigen Eingeladenen nur die Zahl.
create or replace function public.my_circle() returns jsonb
language sql stable security definer set search_path = '' as $$
  with others as (
    select case when f.accepted_at is not null then 'friends' when f.requested_by = public.current_person() then 'outgoing' else 'incoming' end as list,
      jsonb_build_object('id', p.id, 'username', p.username, 'picture', p.picture, 'since', coalesce(f.accepted_at, f.created_at)) as entry, p.username
    from public.friendships f
    join public.profiles p on p.person_id = case when f.person_a = public.current_person() then f.person_b else f.person_a end
    where public.current_person() in (f.person_a, f.person_b)
  ), seats as (
    -- Zu jeder eigenen Zeile (i) alle Zeilen derselben Gruppe (m). Wer leitet, steht nur hier, remove_member() und rename_group() lesen es von hier.
    select m.group_id, m.slot, m.invited_at, m.joined_at, i.joined_at is not null as inside, i.invited_at as asked_at, m.person_id = i.person_id as me,
      row_number() over (partition by m.group_id order by m.joined_at, m.slot) = 1 as lead,
      m.invited_by is not distinct from i.person_id as mine,
      case when m.person_id = i.invited_by and m.joined_at is not null then p.username end as asked_by,
      jsonb_build_object('id', p.id, 'username', p.username, 'picture', p.picture, 'since', coalesce(m.joined_at, m.invited_at)) as entry
    from public.group_members i
    join public.group_members m on m.group_id = i.group_id
    join public.profiles p on p.person_id = m.person_id
    where i.person_id = public.current_person()
  ), circles as (
    select g.id, g.name, g.metrics, s.inside, s.asked_at, max(s.asked_by) as asked_by, bool_or(s.me and s.lead) as lead,
      jsonb_agg(s.entry || jsonb_build_object('lead', s.lead) order by s.joined_at, s.slot) filter (where s.joined_at is not null) as members,
      coalesce(jsonb_agg(s.entry || jsonb_build_object('mine', s.mine) order by s.invited_at, s.slot) filter (where s.joined_at is null), '[]') as invited,
      count(*) filter (where s.joined_at is null and not s.me) as open
    from seats s join public.groups g on g.id = s.group_id
    group by g.id, s.inside, s.asked_at
  )
  select jsonb_build_object(
    'profile', (select jsonb_build_object('id', p.id, 'username', p.username, 'picture', p.picture, 'created_at', p.created_at) from public.profiles p where p.person_id = public.current_person()),
    'friends', (select coalesce(jsonb_agg(entry order by username collate "C"), '[]') from others where list = 'friends'),
    'incoming', (select coalesce(jsonb_agg(entry order by username collate "C"), '[]') from others where list = 'incoming'),
    'outgoing', (select coalesce(jsonb_agg(entry order by username collate "C"), '[]') from others where list = 'outgoing'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'metrics', metrics, 'lead', lead, 'members', members, 'invited', invited) order by name, id), '[]') from circles where inside),
    'invitations', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'metrics', metrics, 'since', asked_at, 'by', asked_by, 'members', members, 'open', open) order by name, id), '[]') from circles where not inside)
  );
$$;

-- Das Bild sehen jetzt auch Personen aus derselben Gruppe, wenn mindestens eine von beiden beigetreten ist. Zwei, die nur eingeladen sind, sehen sich nicht.
create or replace function public.picture_of(p_picture uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.picture_content from public.profiles p where p.picture = p_picture and (
    p.person_id = public.current_person()
    or exists (select from public.friendships f where f.person_a = least(p.person_id, public.current_person()) and f.person_b = greatest(p.person_id, public.current_person()))
    or exists (select from public.group_members i join public.group_members m on m.group_id = i.group_id
      where i.person_id = public.current_person() and m.person_id = p.person_id and (i.joined_at is not null or m.joined_at is not null))
  );
$$;

-- Wie bisher, nur sperrt das Entfernen des Profils vorher die Gruppen.
create or replace function public.set_username(p_username text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_username is null then
    -- Das Löschen ändert auch die Mitgliedschaften dieser Person und die Einladungen von ihr. Deren Gruppen sind deshalb vorher dran, siehe Reihenfolge oben,
    -- und davor das eigene Profil: Danach kommt bis zum Löschen keine Gruppe mehr dazu.
    perform from public.profiles where person_id = public.current_person() for update;
    perform from public.groups where id in (select group_id from public.group_members where public.current_person() in (person_id, invited_by)) order by id for update;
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

-- Erstellt eine Gruppe, man selbst ist sofort beigetreten. Antwort: created oder no_name (noch kein Profil).
-- Gibt es die Kennung schon, man ist dort Mitglied und die Messwerte sind dieselben, war es doppeltes Senden: ebenfalls created, ohne etwas zu ändern.
-- Mit anderen Messwerten wäre das falsch: Nach einer verlorenen Antwort glaubte sonst jemand, er teile weniger, als die Gruppe sieht.
create function public.create_group(p_id uuid, p_name text, p_metrics text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
  -- Sortiert wird nur. Unbekanntes, Doppeltes und Lücken bleiben in der Liste, damit die Tabelle sie ablehnt.
  v_metrics text[] := array(
    select m from unnest(p_metrics) m order by array_position(array['steps', 'sleep_minutes', 'resting_hr', 'hrv_sdnn', 'hrv_garmin', 'weight', 'gym'], m)
  );
begin
  perform from public.profiles where person_id = v_me for key share;
  if not found then return 'no_name'; end if;

  insert into public.groups (id, name, metrics) values (p_id, p_name, v_metrics) on conflict (id) do nothing;
  if found then
    insert into public.group_members (group_id, person_id, slot, joined_at) values (p_id, v_me, 1, now());
  elsif not exists (select from public.groups where id = p_id and metrics = v_metrics)
    or not exists (select from public.group_members where group_id = p_id and person_id = v_me and joined_at is not null) then
    raise exception 'Kennung vergeben' using errcode = 'unique_violation';
  end if;
  return 'created';
exception when check_violation or not_null_violation then
  raise exception 'Gruppe abgelehnt' using errcode = 'check_violation'; -- eigener Text aus demselben Grund wie oben
end;
$$;

-- Lädt eine befreundete Person auf den ersten freien Platz ein. Antwort: invited (auch wenn schon eingeladen), member (schon dabei), full, not_friend
-- oder gone: Die Person gibt es nicht mehr, oder man ist nicht in dieser Gruppe. Ob es die Gruppe überhaupt gibt, erfährt man nicht.
create function public.invite_to_group(p_group uuid, p_person uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
  v_other uuid;
  v_joined timestamptz;
  v_slot smallint;
begin
  -- Beide Profile bleiben so bis zum Ende da. Verschwände eines vor dem Eintragen, nennte die Meldung von Postgres die Kennung des Kontos.
  perform from public.profiles where person_id = v_me for key share;
  select person_id into v_other from public.profiles where id = p_person for key share;
  perform from public.groups where id = p_group for update;
  if not found then return 'gone'; end if;
  if v_other is null or not exists (select from public.group_members where group_id = p_group and person_id = v_me and joined_at is not null) then return 'gone'; end if;

  select joined_at into v_joined from public.group_members where group_id = p_group and person_id = v_other;
  if found then return case when v_joined is null then 'invited' else 'member' end; end if;
  if not exists (select from public.friendships where person_a = least(v_me, v_other) and person_b = greatest(v_me, v_other) and accepted_at is not null) then return 'not_friend'; end if;

  select min(n) into v_slot from generate_series(1, 4) n where not exists (select from public.group_members where group_id = p_group and slot = n);
  if v_slot is null then return 'full'; end if;
  insert into public.group_members (group_id, person_id, slot, invited_by) values (p_group, v_other, v_slot, v_me);
  return 'invited';
end;
$$;

-- Nimmt eine Einladung an oder lehnt sie ab. Die Antwort sagt, ob es danach so ist wie gewünscht: false auch, wenn die Einladung inzwischen zurückgezogen ist
-- oder ein anderes Gerät sie schon angenommen hat. p_metrics sind die Messwerte, die in der Einladung standen: Stimmen sie nicht, gilt die Zusage nicht.
-- Sonst ließe sich eine Gruppe mit derselben Kennung und mehr Messwerten neu anlegen, während die alte Einladung noch offen ist. Ablehnen beendet nie eine Mitgliedschaft, und ohne Ja oder Nein ändert sich nichts.
create function public.answer_invite(p_group uuid, p_accept boolean, p_metrics text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
begin
  perform from public.groups where id = p_group for update;
  if not found then return p_accept is false; end if;
  if p_accept then
    -- Nicht now(): Das ist der Beginn des Aufrufs. Wer lange auf die Gruppe gewartet hat, stünde sonst vor denen, die schon länger dabei sind.
    update public.group_members set joined_at = clock_timestamp()
    where group_id = p_group and person_id = v_me and joined_at is null and exists (select from public.groups where id = p_group and metrics = p_metrics);
    return exists (select from public.group_members where group_id = p_group and person_id = v_me and joined_at is not null);
  elsif not p_accept then
    delete from public.group_members where group_id = p_group and person_id = v_me and joined_at is null;
    return not exists (select from public.group_members where group_id = p_group and person_id = v_me);
  end if;
  return false;
end;
$$;

-- Tritt aus. Eine offene Einladung bleibt stehen, die beantwortet nur answer_invite().
create function public.leave_group(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform from public.groups where id = p_group for update;
  if not found then return; end if;
  delete from public.group_members where group_id = p_group and person_id = public.current_person() and joined_at is not null;
end;
$$;

-- Die Leitung entfernt andere Mitglieder und offene Einladungen. Alle übrigen Mitglieder ziehen nur ihre eigenen Einladungen zurück, solange sie offen sind.
-- Die Antwort sagt, ob die Person danach nicht mehr in der Gruppe steht. Wer selbst nicht dabei ist, bekommt immer false und erfährt damit nichts.
create function public.remove_member(p_group uuid, p_person uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_person();
  v_other uuid := (select person_id from public.profiles where id = p_person);
  v_lead boolean;
begin
  perform from public.groups where id = p_group for update;
  if not found then return false; end if;
  select (g ->> 'lead')::boolean into v_lead from jsonb_array_elements(public.my_circle() -> 'groups') g where g ->> 'id' = p_group::text;
  if not found then return false; end if;

  delete from public.group_members
  where group_id = p_group and person_id = v_other and person_id <> v_me and (v_lead or (invited_by = v_me and joined_at is null));
  return not exists (select from public.group_members where group_id = p_group and person_id = v_other);
end;
$$;

-- Nur die Leitung benennt um. Die Antwort sagt, ob man das durfte.
create function public.rename_group(p_group uuid, p_name text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform from public.groups where id = p_group for update;
  if not found then return false; end if;
  if not exists (select from jsonb_array_elements(public.my_circle() -> 'groups') g where g ->> 'id' = p_group::text and (g ->> 'lead')::boolean) then return false; end if;
  update public.groups set name = p_name where id = p_group;
  return true;
exception when check_violation or not_null_violation then
  raise exception 'Name abgelehnt' using errcode = 'check_violation'; -- eigener Text aus demselben Grund wie oben
end;
$$;

-- Vergleich in einer Gruppe (6.12): ein Eintrag je beigetretenem Mitglied, mit der öffentlichen Kennung und nur den Messwerten der Gruppe. Name und Bild liefert my_circle().
-- Wer nicht beigetreten ist, bekommt null, egal ob es die Gruppe gibt. Heraus kommen nur fertige Ergebnisse, nie Tageswerte, ältere Gewichte, Notizen oder Übungen:
--   steps, sleep_minutes, resting_hr, hrv_sdnn, hrv_garmin: {days, average}, Tage mit Wert und Schnitt der letzten 30 Tage mit heute. Unter sieben Tagen fehlt der Schnitt: Wer täglich nachsieht, könnte sonst den neuesten Tageswert recht genau zurückrechnen.
--   weight: {value, day}, die neueste Zahl, oder null. gym: {week, average}, Tage in dieser Woche und im Schnitt der vier vollen davor, oder null, wenn es nie eines gab.
-- Heute ist für alle das Datum in Berlin, damit derselbe Zeitraum gilt. Künftiges zählt nie.
-- Was ein Mitglied an der App vorbei speichert, darf hier keinen Fehler auslösen: Er träfe die ganze Gruppe.
create function public.compare_group(p_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('id', p.id) || (
    select jsonb_object_agg(k.metric, case k.metric
      when 'weight' then (
        select jsonb_build_object('value', round(w.weight::numeric, 1), 'day', w.day) from public.weight_entries w
        where w.person_id = m.person_id and w.day <= t.today order by w.day desc limit 1
      )
      when 'gym' then (
        select case when min(d.day) <= t.today then jsonb_build_object(
          'week', count(distinct d.day) filter (where d.day between t.monday and t.today),
          'average', round(count(distinct d.day) filter (where d.day between t.monday - 28 and t.monday - 1) / 4.0, 1)
        ) end
        -- Der Tag gilt dort, wo das Training war. Umgerechnet wird nur, was schon war: Ganz späte Zeiten liefen dabei über den Kalender von Postgres hinaus.
        -- Eigene Pläne zählen erst mit Gewicht, sonst wäre auch einer für zu Hause ein Besuch im Gym. „@?“ übergeht jeden Satz, der keine Zahl als Gewicht hat.
        from (
          select (w.started_at at time zone w.time_zone)::date as day from public.workouts w
          where w.person_id = m.person_id and w.started_at <= now() and (w.program = 'gym' or (w.program = 'eigen' and w.sets @? '$[*].weight ? (@ > 0)'))
        ) d
      )
      else (
        select jsonb_build_object('days', count(*), 'average', case when count(*) >= 7 then round(avg(d.value) / k.step) * k.step end)
        -- Eine Quelle je Tag, im selben Rang wie choose() in heute/werte.ts.
        from (
          select distinct on (v.day) v.value::numeric as value from public.daily_metrics v
          where v.person_id = m.person_id and v.metric = k.metric and v.day between t.today - 29 and t.today
          order by v.day, array_position(array['manual', 'apple', 'garmin'], v.source)
        ) d
      )
    end)
    from (select metric, case metric when 'steps' then 100 when 'sleep_minutes' then 5 else 1 end as step from unnest(g.metrics) metric) k
  ) order by m.joined_at, m.slot)
  from public.groups g
  join public.group_members me on me.group_id = g.id and me.person_id = public.current_person() and me.joined_at is not null
  join public.group_members m on m.group_id = g.id and m.joined_at is not null
  join public.profiles p on p.person_id = m.person_id
  cross join (select today, date_trunc('week', today::timestamp)::date as monday from (select (now() at time zone 'Europe/Berlin')::date as today) d) t
  where g.id = p_group;
$$;

revoke execute on function public.drop_empty_group() from public, anon, authenticated, service_role;
revoke execute on function public.create_group(uuid, text, text[]), public.invite_to_group(uuid, uuid), public.answer_invite(uuid, boolean, text[]),
  public.leave_group(uuid), public.remove_member(uuid, uuid), public.rename_group(uuid, text), public.compare_group(uuid) from public, anon, service_role;
grant execute on function public.create_group(uuid, text, text[]), public.invite_to_group(uuid, uuid), public.answer_invite(uuid, boolean, text[]),
  public.leave_group(uuid), public.remove_member(uuid, uuid), public.rename_group(uuid, text), public.compare_group(uuid) to authenticated;

-- Herunterladen ergänzen wie in 20270113000000, ohne Kennungen von Bildern. Löschen braucht nichts Neues: Mit dem Profil verschwinden alle Mitgliedschaften.
-- Der Block lässt sich gefahrlos wiederholen. Er braucht den aus 20270113000000 und bricht ohne ihn ab.
do $do$
declare
  v_old text := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new text := replace(v_old, $a$    'friendships', ($a$, $b$    'groups', (select coalesce(jsonb_agg(jsonb_build_object('status', s.status) || (
        select jsonb_object_agg(key, case when key in ('members', 'invited') then (select coalesce(jsonb_agg(p - 'picture'), '[]') from jsonb_array_elements(value) p) else value end)
        from jsonb_each(t.entry)
      ) order by s.position, t.position), '[]')
      from (select public.my_circle() as circle) c, (values (1, 'groups', 'member'), (2, 'invitations', 'invited')) s (position, list, status),
        jsonb_array_elements(c.circle -> s.list) with ordinality t (entry, position)),
    'friendships', ($b$);
begin
  if v_old not like '%''invitations''%' then
    if v_new = v_old then raise exception 'export_my_data: Stelle für groups fehlt'; end if;
    execute v_new;
  end if;
end;
$do$;
