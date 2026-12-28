-- IK-mat Kontroll · to roller: kontrollør og IK-mat-ansvarlig
-- Kjør hele fila én gang i Supabase → SQL Editor, etter 0007. Kan kjøres flere ganger.
--
-- Kontrollør (felles innlogging): går runder, svarer, tar bilder, melder avvik, låser runden,
--   og kan slette en runde som ikke er låst (f.eks. startet ved en feil). Ser planen og arkivet.
-- IK-mat-ansvarlig (egen innlogging, merket): i tillegg legger inn og endrer planen (stevne, dager, steder),
--   sletter låste runder og henter runder tilbake fra arkivet.
-- Merke en bruker (deretter logge ut og inn igjen):
--   update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"ansvarlig": true}' where email = '…';

create or replace function ikmat_er_ansvarlig() returns boolean language sql stable as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'ansvarlig', '') = 'true'
$$;

-- Planen: alle innloggede leser, bare IK-mat-ansvarlig legger inn, endrer og sletter.
-- «as restrictive» gjelder i tillegg til de vanlige reglene fra 0001, også om 0001 kjøres på nytt.
-- Sletting av stevne står allerede i 0007.
do $$
declare t text;
begin
  foreach t in array array['stevne','stevne_dag','plan_sted'] loop
    execute format('drop policy if exists "%s_ny_ansvarlig" on %I', t, t);
    execute format('create policy "%s_ny_ansvarlig" on %I as restrictive for insert to authenticated with check (ikmat_er_ansvarlig())', t, t);
    execute format('drop policy if exists "%s_endre_ansvarlig" on %I', t, t);
    execute format('create policy "%s_endre_ansvarlig" on %I as restrictive for update to authenticated using (ikmat_er_ansvarlig()) with check (ikmat_er_ansvarlig())', t, t);
  end loop;
  foreach t in array array['stevne_dag','plan_sted'] loop
    execute format('drop policy if exists "%s_slett_ansvarlig" on %I', t, t);
    execute format('create policy "%s_slett_ansvarlig" on %I as restrictive for delete to authenticated using (ikmat_er_ansvarlig())', t, t);
  end loop;
end $$;

-- Arkivet: låste runder slettes og runder hentes tilbake bare av IK-mat-ansvarlig.
-- Egen funksjon og egen trigger, så regelen står også om 0005 kjøres på nytt.
-- «runde_rett» går før «runde_vakt» (alfabetisk), og en avvist endring kommer ikke i historikken.
create or replace function ikmat_runde_rett() returns trigger language plpgsql as $$
begin
  -- uten innlogget bruker (SQL Editor) er alt lov
  if auth.uid() is null or ikmat_er_ansvarlig() then
    return new;
  end if;
  if old.slettet is null and new.slettet is not null and (old.last or new.last) then
    raise exception 'Låste runder kan bare slettes av IK-mat-ansvarlig' using errcode = '42501';
  end if;
  if old.slettet is not null and new.slettet is null then
    raise exception 'Bare IK-mat-ansvarlig kan hente runder tilbake' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists runde_rett on runde;
create trigger runde_rett before update on runde for each row execute function ikmat_runde_rett();
