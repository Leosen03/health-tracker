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

-- Alles für die Seiten „Profil“ und „Freunde“ in einer Antwort.
create function public.my_circle() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profile', (select jsonb_build_object('id', p.id, 'username', p.username, 'picture', p.picture, 'created_at', p.created_at) from public.profiles p where p.person_id = public.current_person())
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

-- Der verschlüsselte Inhalt eines Bildes, geprüft bei jedem Abruf. Wer es nicht sehen darf, bekommt dasselbe wie bei einer erfundenen Kennung.
create function public.picture_of(p_picture uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.picture_content from public.profiles p where p.picture = p_picture and p.person_id = public.current_person();
$$;

revoke execute on function public.my_circle(), public.set_username(text), public.set_picture(uuid, text), public.picture_of(uuid) from public, anon, service_role;
grant execute on function public.my_circle(), public.set_username(text), public.set_picture(uuid, text), public.picture_of(uuid) to authenticated;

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
