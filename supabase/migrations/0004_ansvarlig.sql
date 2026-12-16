-- IK-mat Kontroll · hvem kan slette låste runder
-- Kjør hele fila én gang i Supabase → SQL Editor, etter 0003. Kan kjøres flere ganger.

-- Låste runder er dokumentasjon. Bare brukere som er merket som IK-mat-ansvarlig kan slette dem (erstatter
-- regelen om e-postdomenet i 0003). Merke en bruker, deretter må brukeren logge ut og inn igjen:
--   update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"ansvarlig": true}' where email = '…';
create or replace function ikmat_runde_last() returns trigger language plpgsql as $$
begin
  -- bare koblingen til stevneplanen får endres etter låsing (f.eks. når planen importeres på nytt)
  if old.last and row(new.id, new.event, new.tpl, new.dato, new.kontrollor_navn, new.last, new.last_tid, new.skift)
       is distinct from row(old.id, old.event, old.tpl, old.dato, old.kontrollor_navn, old.last, old.last_tid, old.skift) then
    raise exception 'Runden er låst og kan ikke endres';
  end if;
  if new.slettet is distinct from old.slettet then
    -- uten innlogget bruker (SQL Editor) er alt lov
    if old.last and auth.uid() is not null and coalesce(auth.jwt() -> 'app_metadata' ->> 'ansvarlig', '') <> 'true' then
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
