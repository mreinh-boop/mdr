-- IK-mat Kontroll · flere bilder per punkt
-- Kjør hele fila én gang i Supabase → SQL Editor, etter 0005. Kan kjøres flere ganger.

-- Det første bildet står som før i «foto», resten her (stier i Storage-bøtta "foto").
-- Eldre app-versjoner sender ikke kolonnen og lar den derfor stå urørt.
alter table svar add column if not exists ekstra_foto text[] not null default '{}';

-- Be Data API lese skjemaet på nytt, så den nye kolonnen er tilgjengelig med en gang.
notify pgrst, 'reload schema';
