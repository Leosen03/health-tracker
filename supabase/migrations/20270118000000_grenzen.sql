-- Aufgabe 6.16: Einladen dürfen nur Konten mit einem Vermerk, dazu Grenzen für Gruppen, offene Einladungen und Fotos.
-- Setzt 20270117000000_konto_loeschen.sql voraus. Läuft vor oder nach dem Veröffentlichen der App und lässt sich gefahrlos wiederholen.
-- Keine Zeile wird geändert oder gelöscht. Wer schon über einer Grenze liegt, behält alles, nur Neues kommt nicht dazu.
-- Danach von Hand eintragen, wer einladen darf: docs/supabase-einrichten.md, Abschnitt 31. Bis dahin darf es niemand.

do $do$
begin
  if to_regprocedure('public.delete_my_account()') is null then raise exception 'Zuerst 20270117000000_konto_loeschen.sql ausführen'; end if;
end;
$do$;

-- Der Vermerk steht beim Konto in raw_app_meta_data, dort wo schon die Einwilligung steht. Eine Person kann ihn nicht selbst ändern.
-- Gelesen wird er hier und nicht aus dem Zugriffstoken, denn das weiß bis zu einer Stunde nichts davon, wenn er wegfällt.
-- Braucht die Rechte des Besitzers, weil Angemeldete auth.users nicht lesen dürfen.
create or replace function public.may_invite() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select raw_app_meta_data -> 'einladen' = 'true' from auth.users where id = auth.uid()), false);
$$;
revoke execute on function public.may_invite() from public, anon, service_role;
grant execute on function public.may_invite() to authenticated;

drop policy if exists "eigene Zeilen anlegen" on public.invite_codes;
create policy "eigene Zeilen anlegen" on public.invite_codes for insert to authenticated
  with check (person_id = (select public.current_person()) and (select public.may_invite()));

-- Höchstens zehn Gruppen je Person und 20 offene Einladungen, die von ihr kommen. Gezählt wird nach dem Eintragen, die Sperre lässt
-- gleichzeitige Aufrufe einer Person nacheinander dran. Sie kommt immer nach der Sperre der Gruppe, so warten zwei nie gegenseitig aufeinander.
-- Eigene Fehlernummern, damit die App den Grund nennen kann.
create or replace function public.limit_groups() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.joined_at is not null then
    perform pg_advisory_xact_lock(hashtextextended('groups ' || new.person_id, 0));
    if (select count(*) from public.group_members where person_id = new.person_id and joined_at is not null) > 10 then
      raise exception 'Höchstens zehn Gruppen' using errcode = 'HT001';
    end if;
  elsif new.invited_by is not null then
    perform pg_advisory_xact_lock(hashtextextended('invitations ' || new.invited_by, 0));
    if (select count(*) from public.group_members where invited_by = new.invited_by and joined_at is null) > 20 then
      raise exception 'Höchstens 20 offene Einladungen' using errcode = 'HT002';
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists limit_groups on public.group_members;
create trigger limit_groups after insert or update of joined_at on public.group_members for each row execute function public.limit_groups();

-- Fotos sind der größte Posten: Der Gratis-Tarif hat 500 MB für alle zusammen. 20 MB sind etwa 150 Fotos.
-- octet_length liest nur die Länge, nicht das Foto. Für den Server gilt die Grenze nicht: Mit seinem Schlüssel schreibt nur die Sicherung
-- Fotos zurück, und sie bräche sonst mittendrin ab.
create or replace function public.limit_photos() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'service_role' then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('weight_photos ' || new.person_id, 0));
  if (select sum(octet_length(content)) from public.weight_photos where person_id = new.person_id) > 20000000 then
    raise exception 'Kein Platz für weitere Fotos' using errcode = 'HT003';
  end if;
  return null;
end;
$$;
drop trigger if exists limit_photos on public.weight_photos;
create trigger limit_photos after insert on public.weight_photos for each row execute function public.limit_photos();

revoke execute on function public.limit_groups(), public.limit_photos() from public, anon, authenticated, service_role;
