/* Supabase-klient og mapping mellom app-modell og tabeller. */
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const sb = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null

/* ---------- app → rader ---------- */
export const rad = {
  // skift/rundekort sendes bare når stevnet har rundekort (krever migrasjon 0002)
  stevne: (st) => ({
    id: st.id, nr: st.nr || '', navn: st.navn, kilde: st.kilde || '', qa: st.qa || [],
    ...(st.skift?.length ? { skift: st.skift, rundekort: st.rundekort || {} } : {}),
  }),
  dag: (st, d) => ({ id: d.id, stevne_id: st.id, dato: d.dato, ukedag: d.ukedag || '', info: d.info || '' }),
  sted: (d, s, n) => ({
    id: s.id, dag_id: d.id, gruppe: s.gruppe, navn: s.navn, tider: s.tider || '', vindu: s.vindu || '',
    ubekreftet: !!s.ubekreftet, aktiv: !!s.aktiv, notes: s.notes || [], kort: s.kort || [],
    mal_tpl: s.mal?.tpl || null, mal_id: s.mal?.id || null, sortering: n,
  }),
  runde: (r) => ({
    id: r.id, stevne_id: r.stevneId || null, event: r.event, tpl: r.tpl, dato: r.dato, kontrollor_navn: r.kontrollor, last: !!r.last, last_tid: r.lastTid || null,
    ...(r.skift ? { skift: r.skift } : {}),
  }),
  rundeSted: (r, rs, n) => ({ id: rs.id, runde_id: r.id, plan_sted_id: rs.planStedId || null, sortering: n, def: rs.def, ferdig: !!rs.ferdig, kontrollert_kl: rs.tid || null }),
  // ekstra_foto bare når databasen har kolonnen (0006), ellers ville svaret bli avvist
  svar: (rs, i, a, flereBilder = false) => ({
    runde_sted_id: rs.id, idx: +i, verdi: a.v ?? null, notat: a.note ?? null, foto: a.fotoPath || null, endret: new Date().toISOString(),
    ...(flereBilder ? { ekstra_foto: (a.ekstra || []).map((b) => b.fotoPath).filter(Boolean) } : {}),
  }),
  avvik: (a) => ({
    id: a.id, runde_id: a.runde, runde_sted_id: a.rs, sted_navn: a.navn, idx: a.i, niva: a.lvl, tekst: a.tekst,
    verdi: a.verdi || '', krav: a.krav || '', notat: a.notat || '', dato: a.dato, tid: a.tid || '', av: a.av || '',
    status: a.status, tiltak: a.tiltak || '', lukket: a.lukket || null,
  }),
}
export const pk = {
  stevne: ['id'], stevne_dag: ['id'], plan_sted: ['id'], runde: ['id'], runde_sted: ['id'], svar: ['runde_sted_id', 'idx'], avvik: ['id'],
}

/** Har databasen kolonnen (er migrasjonen kjørt)? true / false, eller null uten nett. */
async function dbHar(tabell, kolonne) {
  const { error } = await sb.from(tabell).select(kolonne).limit(1)
  if (!error) return true
  return /column|schema/i.test(error.message || '') || (error.message || '').includes(kolonne) ? false : null
}
/** Kontrollskift: migrasjon 0002. */
export const dbHarSkift = () => dbHar('stevne', 'skift')
/** Sletting av runder med arkiv og historikk: migrasjon 0005 (bygger på 0003). */
export const dbHarArkiv = () => dbHar('runde', 'slettet_grunn')
/** Flere bilder per punkt: migrasjon 0006. */
export const dbHarFlereBilder = () => dbHar('svar', 'ekstra_foto')

/** Historikken for en runde (låst, slettet, hentet tilbake), eldste først. null uten nett eller uten migrasjon 0005. */
export async function hentLogg(rundeId) {
  const { data, error } = await sb.from('runde_logg').select('*').eq('runde_id', rundeId).order('id')
  return error ? null : data
}

/* ---------- hent alt (små datamengder i testfasen; side for side forbi 1000-grensen) ---------- */
async function alle(tabell, order) {
  const ut = []
  for (let fra = 0; ; fra += 1000) {
    let q = sb.from(tabell).select('*').range(fra, fra + 999)
    if (order) q = q.order(order)
    const { data, error } = await q
    if (error) throw error
    ut.push(...data)
    if (data.length < 1000) return ut
  }
}

/* ---------- rader → app ---------- */
export async function hentAlt() {
  const [stevner, dager, steder, runder, rsteder, svar, avvik] = await Promise.all([
    alle('stevne', 'opprettet'), alle('stevne_dag', 'dato'), alle('plan_sted', 'sortering'),
    alle('runde', 'opprettet'), alle('runde_sted', 'sortering'), alle('svar'), alle('avvik', 'dato'),
  ])
  // slettede runder er bare markert i databasen: de ligger i arkivet, med avvikene sine
  const slettet = new Set(runder.filter((r) => r.slettet).map((r) => r.id))
  const svarPer = new Map()
  svar.forEach((s) => {
    if (!svarPer.has(s.runde_sted_id)) svarPer.set(s.runde_sted_id, {})
    const a = {}
    if (s.verdi != null) a.v = s.verdi
    if (s.notat != null) a.note = s.notat
    // første bilde i «foto», resten i «ekstra_foto»; mangler det første (eldre app har fjernet det), rykker neste opp
    const stier = [s.foto, ...(s.ekstra_foto || [])].filter(Boolean)
    if (stier.length) { a.photo = stier[0]; a.fotoPath = stier[0] }
    if (stier.length > 1) a.ekstra = stier.slice(1).map((p) => ({ photo: p, fotoPath: p }))
    svarPer.get(s.runde_sted_id)[s.idx] = a
  })
  const tilRunde = (r) => ({
    id: r.id, stevneId: r.stevne_id, event: r.event, tpl: r.tpl, dato: r.dato, kontrollor: r.kontrollor_navn,
    last: r.last, lastTid: r.last_tid, skift: r.skift || null, opprettet: r.opprettet,
    steder: rsteder.filter((x) => x.runde_id === r.id).map((x) => ({
      id: x.id, planStedId: x.plan_sted_id, def: x.def, ferdig: x.ferdig, tid: x.kontrollert_kl, svar: svarPer.get(x.id) || {},
    })),
  })
  const alleAvvik = avvik.map((a) => ({
    id: a.id, runde: a.runde_id, rs: a.runde_sted_id, navn: a.sted_navn, i: a.idx, lvl: a.niva, tekst: a.tekst,
    verdi: a.verdi, krav: a.krav, notat: a.notat, dato: a.dato, tid: a.tid, av: a.av, status: a.status, tiltak: a.tiltak, lukket: a.lukket,
  }))
  return {
    stevner: stevner.map((st) => ({
      id: st.id, nr: st.nr, navn: st.navn, kilde: st.kilde, qa: st.qa || [], skift: st.skift || [], rundekort: st.rundekort || {},
      dager: dager.filter((d) => d.stevne_id === st.id).map((d) => ({
        id: d.id, dato: d.dato, ukedag: d.ukedag, info: d.info,
        steder: steder.filter((s) => s.dag_id === d.id).map((s) => ({
          id: s.id, gruppe: s.gruppe, navn: s.navn, tider: s.tider, vindu: s.vindu, ubekreftet: s.ubekreftet,
          aktiv: s.aktiv, notes: s.notes || [], kort: s.kort || [], mal: s.mal_tpl ? { tpl: s.mal_tpl, id: s.mal_id } : null,
        })),
      })),
    })),
    runder: runder.filter((r) => !slettet.has(r.id)).reverse().map(tilRunde),
    arkiv: runder.filter((r) => slettet.has(r.id)).sort((a, b) => b.slettet.localeCompare(a.slettet)).map((r) => ({
      ...tilRunde(r), slettet: { tid: r.slettet, navn: r.slettet_navn || '', grunn: r.slettet_grunn || '' }, avvik: alleAvvik.filter((a) => a.runde === r.id),
    })),
    avvik: alleAvvik.filter((a) => !slettet.has(a.runde)),
  }
}

/* ---------- én operasjon fra køen ---------- */
/** Feil med HTTP-status, så køen kan skille «prøv igjen senere» (0, 401, 429, 5xx) fra «avvist av databasen». */
function dbFeil(error, status) {
  const e = new Error(error?.message || String(error))
  const s = status ?? error?.status ?? error?.statusCode
  e.status = s == null || s === '' ? undefined : Number(s)
  e.code = error?.code
  return e
}

export async function utfor(op) {
  if (op.kind === 'foto') {
    const blob = await (await fetch(op.data)).blob()
    const { error } = await sb.storage.from('foto').upload(op.path, blob, { contentType: 'image/jpeg', upsert: true })
    if (error) throw dbFeil(error)
    return
  }
  if (op.kind === 'upsert') {
    const { error, status } = await sb.from(op.table).upsert(op.row, { onConflict: pk[op.table].join(',') })
    if (error) throw dbFeil(error, status)
    return
  }
  if (op.kind === 'delete') {
    let q = sb.from(op.table).delete()
    Object.entries(op.match).forEach(([k, v]) => { q = q.eq(k, v) })
    const { error, status } = await q
    if (error) throw dbFeil(error, status)
  }
}

/** Be om ny innlogging når databasen svarer 401 (utløpt økt). Feiler stille – køen blir liggende uansett. */
export function fornyOkt() { return sb.auth.refreshSession().catch(() => {}) }

const urlCache = new Map()
export async function fotoUrl(path) {
  if (!path || path.startsWith('data:')) return path
  if (urlCache.has(path)) return urlCache.get(path)
  const { data, error } = await sb.storage.from('foto').createSignedUrl(path, 3600)
  if (error) throw error
  urlCache.set(path, data.signedUrl)
  return data.signedUrl
}

export async function fotoDataUrl(path) {
  if (!path || path.startsWith('data:')) return path
  const { data, error } = await sb.storage.from('foto').download(path)
  if (error) throw error
  return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(data) })
}
