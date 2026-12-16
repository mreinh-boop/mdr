-- IK-mat Kontroll · arkiv og historikk for runder
-- Kjør hele fila én gang i Supabase → SQL Editor, etter 0004. Kan kjøres flere ganger.

-- Slettede runder ligger i arkivet i appen, med hvem, når og hvorfor, og kan hentes tilbake.
-- Alle innloggede kan derfor slette også låste runder (erstatter regelen om IK-mat-ansvarlig i 0004).
alter table runde add column if not exists slettet_navn  text;
alter table runde add column if not exists slettet_grunn text;

-- Historikk: skrives bare av triggeren under. Appen kan lese, aldri endre eller slette.
-- Ingen fremmednøkkel: historikken står selv om en runde skulle bli fjernet i databasen.
create table if not exists runde_logg (
  id       bigint generated always as identity primary key,
  runde_id uuid not null,
  tid      timestamptz not null default now(),
  hendelse text not null check (hendelse in ('låst','slettet','hentet tilbake')),
  navn     text,
  grunn    text,
  bruker   uuid
);
create index if not exists runde_logg_runde on runde_logg(runde_id);
alter table runde_logg enable row level security;
revoke all on runde_logg from anon, authenticated;
grant select on runde_logg to authenticated;
drop policy if exists "runde_logg_les" on runde_logg;
create policy "runde_logg_les" on runde_logg for select to authenticated using (true);

-- runder som ble slettet før arkivet fantes
insert into runde_logg (runde_id, hendelse, tid, bruker)
  select r.id, 'slettet', r.slettet, r.slettet_av from runde r
  where r.slettet is not null and not exists (select 1 from runde_logg l where l.runde_id = r.id);

-- Eget navn på funksjon og trigger: da står reglene selv om 0001–0004 blir kjørt en gang til.
create or replace function ikmat_runde_vakt() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- bare koblingen til stevneplanen får endres etter låsing (f.eks. når planen importeres på nytt)
  if old.last and row(new.id, new.event, new.tpl, new.dato, new.kontrollor_navn, new.last, new.last_tid, new.skift)
       is distinct from row(old.id, old.event, old.tpl, old.dato, old.kontrollor_navn, old.last, old.last_tid, old.skift) then
    raise exception 'Runden er låst og kan ikke endres';
  end if;
  if new.last and not old.last then
    insert into runde_logg (runde_id, hendelse, navn, bruker) values (new.id, 'låst', new.kontrollor_navn, auth.uid());
  end if;

  if old.slettet is null and new.slettet is not null then
    if old.last and auth.uid() is not null and (coalesce(btrim(new.slettet_navn), '') = '' or coalesce(btrim(new.slettet_grunn), '') = '') then
      raise exception 'Skriv hvem som sletter og hvorfor';
    end if;
    new.slettet := now();
    new.slettet_av := auth.uid();
    insert into runde_logg (runde_id, hendelse, navn, grunn, bruker) values (new.id, 'slettet', new.slettet_navn, new.slettet_grunn, auth.uid());
  elsif old.slettet is not null and new.slettet is null then
    -- hentes tilbake: appen sender navnet i slettet_navn
    insert into runde_logg (runde_id, hendelse, navn, bruker)
      values (new.id, 'hentet tilbake', case when auth.uid() is null then 'SQL Editor' else new.slettet_navn end, auth.uid());
    new.slettet_av := null; new.slettet_navn := null; new.slettet_grunn := null;
  else
    -- allerede slettet (f.eks. fra to enheter): den første slettingen står
    new.slettet := old.slettet; new.slettet_av := old.slettet_av;
    new.slettet_navn := old.slettet_navn; new.slettet_grunn := old.slettet_grunn;
  end if;
  return new;
end $$;

drop trigger if exists runde_last on runde;
drop trigger if exists runde_vakt on runde;
create trigger runde_vakt before update on runde for each row execute function ikmat_runde_vakt();

-- Be Data API lese skjemaet på nytt, så de nye kolonnene er tilgjengelige med en gang.
notify pgrst, 'reload schema';
