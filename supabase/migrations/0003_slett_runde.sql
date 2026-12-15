-- IK-mat Kontroll · runder kan slettes fra appen
-- Kjør hele fila én gang i Supabase → SQL Editor, etter 0001 og 0002. Kan kjøres flere ganger.

-- Sletting er en markering: runden forsvinner fra appen på alle enheter, men raden blir liggende her
-- med tidspunkt og bruker. Hente tilbake:  update runde set slettet = null where id = '…';
alter table runde add column if not exists slettet    timestamptz;
alter table runde add column if not exists slettet_av uuid;

create or replace function ikmat_runde_last() returns trigger language plpgsql as $$
begin
  -- bare koblingen til stevneplanen får endres etter låsing (f.eks. når planen importeres på nytt)
  if old.last and row(new.id, new.event, new.tpl, new.dato, new.kontrollor_navn, new.last, new.last_tid, new.skift)
       is distinct from row(old.id, old.event, old.tpl, old.dato, old.kontrollor_navn, old.last, old.last_tid, old.skift) then
    raise exception 'Runden er låst og kan ikke endres';
  end if;
  if new.slettet is distinct from old.slettet then
    -- låste runder er dokumentasjon: den felles innloggingen (…@kmdr.de) kan bare slette runder som pågår
    if old.last and lower(coalesce(auth.jwt() ->> 'email', '')) like '%@kmdr.de' then
      raise exception 'Låste runder kan bare slettes av IK-mat-ansvarlig';
    end if;
    if new.slettet is null then
      new.slettet_av := null;
    else
      new.slettet := now();
      new.slettet_av := auth.uid();
    end if;
  else
    new.slettet_av := old.slettet_av;
  end if;
  return new;
end $$;

-- Be Data API lese skjemaet på nytt, så de nye kolonnene er tilgjengelige med en gang.
notify pgrst, 'reload schema';
