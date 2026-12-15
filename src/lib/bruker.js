// Anmeldung mit Benutzername: Supabase kennt nur E-Mail-Adressen. Ein Name ohne @ wird deshalb
// auf die eigene Domain ergänzt («navn» → «navn@kmdr.de»). Volle Adressen bleiben, wie sie sind.
export const BRUKERDOMENE = 'kmdr.de'

/** Eingabe im Anmeldefeld → Adresse für Supabase; null, wenn die Eingabe nicht brauchbar ist. */
export function tilEpost(inntasting) {
  const t = String(inntasting || '').trim().toLowerCase()
  if (t.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : null
  return /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/.test(t) ? `${t}@${BRUKERDOMENE}` : null
}

/** Gemeinsamer Zugang (nur Benutzername)? Er darf laufende Runden löschen, gesperrte nicht – wie in 0003_slett_runde.sql. */
export const erFelles = (epost) => String(epost || '').toLowerCase().endsWith('@' + BRUKERDOMENE)

/** Adresse aus Supabase → Anzeige in der App (ohne die ergänzte Domain). */
export function visBruker(epost) {
  const e = String(epost || '')
  return e.endsWith('@' + BRUKERDOMENE) ? e.slice(0, -BRUKERDOMENE.length - 1) : e
}
