-- IK-mat Kontroll · kontrollskift med rundekort (BUK3 Nyttårscamp og senere)
-- Kjør hele fila én gang i Supabase → SQL Editor, etter 0001. Kan kjøres flere ganger.

-- Rundekortene henger på stevnet: skiftene (med rute og sjekkpunkter) og fellesdelen
-- (grenser, ved avvik, på hver stasjon). Fila rundekort_*.json er kilden; importen erstatter alt.
alter table stevne add column if not exists skift     jsonb not null default '[]';
alter table stevne add column if not exists rundekort jsonb not null default '{}';

-- En runde kan være et kontrollskift: øyeblikksbilde av kortet (tid, start, fokus, husk, ved avvik).
alter table runde add column if not exists skift jsonb;
alter table runde drop constraint if exists runde_tpl_check;
alter table runde add constraint runde_tpl_check check (tpl in ('kiosk','utlevering','kjokken','skift'));

-- Låste runder: heller ikke skift-hodet kan endres etterpå.
create or replace function ikmat_runde_last() returns trigger language plpgsql as $$
begin
  -- bare koblingen til stevneplanen får endres etter låsing (f.eks. når planen importeres på nytt)
  if old.last and row(new.id, new.event, new.tpl, new.dato, new.kontrollor_navn, new.last, new.last_tid, new.skift)
       is distinct from row(old.id, old.event, old.tpl, old.dato, old.kontrollor_navn, old.last, old.last_tid, old.skift) then
    raise exception 'Runden er låst og kan ikke endres';
  end if;
  return new;
end $$;

-- Be Data API lese skjemaet på nytt, så de nye kolonnene er tilgjengelige med en gang.
notify pgrst, 'reload schema';
