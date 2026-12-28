-- IK-mat Kontroll · bare IK-mat-ansvarlig kan slette et stevne (hele planen med dager, steder og kontrollskift)
-- Kjør hele fila én gang i Supabase → SQL Editor, etter 0006. Kan kjøres flere ganger.

-- Kontrollører (felles innlogging) skal ikke kunne slette planen. Å importere planen på nytt sletter også det
-- gamle stevnet, derfor er import og sletting skjult i appen for alle som ikke er merket som IK-mat-ansvarlig.
-- Merke en bruker (deretter logge ut og inn igjen):
--   update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"ansvarlig": true}' where email = '…';
-- «as restrictive» gjelder i tillegg til de vanlige reglene, også om 0001 kjøres på nytt.
drop policy if exists "stevne_slett_ansvarlig" on stevne;
create policy "stevne_slett_ansvarlig" on stevne as restrictive for delete to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'ansvarlig', '') = 'true');
