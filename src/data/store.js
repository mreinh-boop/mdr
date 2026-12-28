/* App-tilstand + handlinger. Lokal modus (uten Supabase) eller sky-modus med offline-kø. */
import { reactive, watch, toRaw } from 'vue'
import { sb, rad, hentAlt, utfor, fornyOkt, dbHarFlereBilder } from './sky.js'
import { alleBilder, bildePatch } from '../lib/bilde.js'
import { uid, today, nowTime, ukedag } from '../lib/tid.js'
import { sjekkpunkter } from '../lib/katalog.js'
import { problemer } from '../lib/vurdering.js'
import { skiftSteder, skiftHode } from '../lib/rundekort.js'
import { erAnsvarlig } from '../lib/bruker.js'

const CACHE = 'ikmat-v1'
const KO = 'ikmat-ko-v1'
const AVVIST = 'ikmat-avvist-v1'
const FLERE = 'ikmat-flere-bilder'

// plass: hvor man var i en påbegynt runde (runde-id → {si, pi}), bare på denne enheten
export const S = reactive({ stevner: [], runder: [], arkiv: [], avvik: [], valgtStevne: null, aktiv: null, navn: '', plass: {} })
export const app = reactive({
  modus: sb ? 'sky' : 'lokal', bruker: null, klar: false, online: navigator.onLine,
  ko: [], avvist: [], synker: false, feil: [], sistSynk: null, route: { tab: 'runde' },
  meldinger: [],
  // kan databasen lagre flere bilder per punkt (0006)? null = ikke sjekket
  flereBilder: null,
  // kontroll av ett sted som er åpnet, men ikke påbegynt (se lagUtkast); lagres ikke
  utkast: null,
})

/* ---------- melding (toast) ---------- */
export function melding(tekst) {
  const id = uid(); app.meldinger.push({ id, tekst })
  setTimeout(() => { const i = app.meldinger.findIndex((m) => m.id === id); if (i >= 0) app.meldinger.splice(i, 1) }, 3000)
}
export function go(route) { app.route = route; window.scrollTo(0, 0) }

/** IK-mat-ansvarlig: legger inn og endrer planen, sletter låste runder og henter runder tilbake (databasen sjekker det samme, 0007/0008).
 *  Kontrollører (felles tilgang): går runder og kan slette en runde som ikke er låst. Lokal testmodus: alle. */
export const ansvarlig = () => app.modus !== 'sky' || erAnsvarlig(app.bruker)
export const kanSletteRunde = (r) => !!r && (!r.last || ansvarlig())

/* ---------- lokal lagring ---------- */
function lagreLokalt() {
  try {
    const ventendeFoto = new Set([...app.ko, ...app.avvist.map((a) => a.op)].filter((o) => o.kind === 'foto').map((o) => o.path))
    // bilder som allerede er lastet opp, lagres bare som sti (sparer plass)
    const kopi = JSON.parse(JSON.stringify(S))
    if (app.modus === 'sky') [...kopi.runder, ...kopi.arkiv].forEach((r) => r.steder.forEach((rs) => Object.values(rs.svar || {}).forEach((a) => {
      if (a.fotoPath && !ventendeFoto.has(a.fotoPath)) a.photo = a.fotoPath
      ;(a.ekstra || []).forEach((b) => { if (b.fotoPath && !ventendeFoto.has(b.fotoPath)) b.photo = b.fotoPath })
    })))
    localStorage.setItem(CACHE, JSON.stringify(kopi))
    localStorage.setItem(KO, JSON.stringify(app.ko))
    localStorage.setItem(AVVIST, JSON.stringify(app.avvist))
  } catch (e) { melding('Kunne ikke lagre på enheten (fullt minne?)') }
}
let lagreTimer = null
watch(S, () => { clearTimeout(lagreTimer); lagreTimer = setTimeout(lagreLokalt, 300) }, { deep: true })

function lesLokalt() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) || 'null')
    if (c) Object.assign(S, c)
    app.ko = JSON.parse(localStorage.getItem(KO) || '[]')
    app.avvist = JSON.parse(localStorage.getItem(AVVIST) || '[]')
    app.flereBilder = JSON.parse(localStorage.getItem(FLERE) || 'null')
  } catch (e) { /* tom start */ }
}

/* ---------- kø mot Supabase ---------- */
function leggIKo(op) {
  if (app.modus !== 'sky') return
  op.key = op.kind === 'foto' ? 'foto:' + op.path
    : op.kind === 'upsert' ? `u:${op.table}:${(op.pkVal || op.row.id || '')}`
    : `d:${op.table}:${JSON.stringify(op.match)}`
  // En ny versjon av samme rad erstatter en som databasen avviste tidligere (ellers kunne «Prøv igjen» sende den gamle).
  const erstatter = op.kind === 'delete' && op.match?.id ? [op.key, `u:${op.table}:${op.match.id}`] : [op.key]
  if (app.avvist.some((a) => erstatter.includes(a.op.key))) app.avvist = app.avvist.filter((a) => !erstatter.includes(a.op.key))
  // Samme rad flere ganger: nyeste versjon på samme plass i køen (forelder før barn).
  // Unntak: runde-hodet legges alltid sist, ellers kan låsingen komme før de siste svarene.
  const i = op.table === 'runde' ? -1 : app.ko.findIndex((o) => o.key === op.key)
  if (i >= 0 && op.kind === 'upsert') app.ko[i] = op
  else app.ko.push(op)
  lagreLokalt()
  planleggSynk()
}
const upsert = (table, row, pkVal) => leggIKo({ kind: 'upsert', table, row, pkVal })
const slett = (table, match) => leggIKo({ kind: 'delete', table, match })

let synkTimer = null
function planleggSynk(ms = 800) { clearTimeout(synkTimer); synkTimer = setTimeout(synk, ms) }

const erNettfeil = (e) => !navigator.onLine || /fetch|network|timeout|Load failed/i.test(String(e?.message || e))
/** Midlertidig: ingen nett, tjenesten svarer ikke (408, 429, 5xx) eller økta må fornyes (401). Da blir alt liggende i køen. */
const erMidlertidig = (e) => erNettfeil(e) || [0, 401, 408, 429].includes(e?.status) || e?.status >= 500 || /jwt|token is expired/i.test(String(e?.message || e))

export async function synk() {
  if (app.modus !== 'sky' || !app.bruker || app.synker) return
  if (!app.ko.length) return
  app.synker = true
  try {
    while (app.ko.length) {
      const op = app.ko[0]
      let avvist = null
      try { await utfor(op) }
      catch (e) {
        if (erMidlertidig(e)) {
          if (e?.status === 401 || /jwt|token is expired/i.test(String(e?.message || e))) fornyOkt()
          planleggSynk(15000); break
        }
        avvist = `${op.table || 'bilde'}: ${e.message || e}`
      }
      // Ble raden endret mens den var underveis, står den nye versjonen på samme plass og sendes i neste runde.
      if (app.ko[0] !== op) continue
      // Databasen avviste endringen: ut av køen, men den blir liggende på enheten og vises til noen har tatt stilling til den.
      if (avvist) app.avvist.push({ op, dato: today(), tid: nowTime(), tekst: avvist })
      app.ko.shift()
      lagreLokalt()
    }
    if (!app.ko.length) app.sistSynk = nowTime()
  } finally { app.synker = false }
}

/** Send de avviste endringene på nytt: de legges først i køen, i samme rekkefølge som de ble gjort. */
export async function provAvvistIgjen() {
  if (!app.avvist.length) return
  app.ko.unshift(...app.avvist.map((a) => a.op))
  app.avvist = []
  lagreLokalt()
  await synk()
  melding(app.avvist.length ? 'Databasen avviser fortsatt endringene' : app.ko.length ? 'Venter på nett – sendes automatisk' : 'Alt er lagret')
}

/** Gi opp de avviste endringene: de slettes fra enheten, og appen viser det som står i databasen. */
export async function forkastAvvist() {
  app.avvist = []
  lagreLokalt()
  await oppdaterFraSky()
}

/** Hent alt fra databasen (bare når køen er tom og ingenting er avvist, ellers vinner lokale endringer først). */
export async function oppdaterFraSky() {
  if (app.modus !== 'sky' || !app.bruker) return
  await synk()
  sjekkFlereBilder()
  if (app.ko.length || app.avvist.length) return
  try {
    const d = await hentAlt()
    S.stevner = d.stevner; S.runder = d.runder; S.arkiv = d.arkiv; S.avvik = d.avvik
    if (!S.stevner.some((s) => s.id === S.valgtStevne)) S.valgtStevne = S.stevner[0]?.id || null
    if (S.aktiv && !S.runder.some((r) => r.id === S.aktiv && !r.last)) S.aktiv = null
    app.sistSynk = nowTime()
  } catch (e) {
    if (!erNettfeil(e)) app.feil.unshift({ tid: nowTime(), tekst: 'Henting: ' + (e.message || e) })
  }
}

/** Er 0006 kjørt? Spør ved hver henting til svaret er ja (da blir det ja). Uten nett gjelder det enheten visste sist. */
let flereSjekket = false
async function sjekkFlereBilder() {
  if (flereSjekket || app.modus !== 'sky' || !app.bruker || !app.online) return
  const svar = await dbHarFlereBilder()
  if (svar === null) return
  if (svar) flereSjekket = true
  app.flereBilder = svar
  localStorage.setItem(FLERE, JSON.stringify(svar))
}

/* ---------- oppstart ---------- */
export async function start() {
  lesLokalt()
  window.addEventListener('online', () => { app.online = true; synk().then(oppdaterFraSky) })
  window.addEventListener('offline', () => { app.online = false })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') oppdaterFraSky() })
  if (app.modus === 'sky') {
    const { data } = await sb.auth.getSession()
    app.bruker = data.session?.user || null
    sb.auth.onAuthStateChange((_e, session) => {
      const før = app.bruker?.id
      app.bruker = session?.user || null
      if (app.bruker && app.bruker.id !== før) oppdaterFraSky()
    })
    if (app.bruker) await oppdaterFraSky()
  }
  if (!S.navn && app.bruker?.user_metadata?.navn) S.navn = app.bruker.user_metadata.navn
  if (!S.stevner.length && !S.runder.some((r) => !r.last)) app.route = { tab: 'plan' }
  app.klar = true
}

/* ---------- PLAN ---------- */
export const finnStevne = (id) => S.stevner.find((s) => s.id === id)
export const valgtStevne = () => finnStevne(S.valgtStevne) || S.stevner[0] || null

function lagreHeleStevnet(st) {
  upsert('stevne', rad.stevne(st))
  st.dager.forEach((d) => { upsert('stevne_dag', rad.dag(st, d)); d.steder.forEach((s, n) => upsert('plan_sted', rad.sted(d, s, n))) })
}

export function importerStevne(ny) {
  if (!ansvarlig()) return null
  const gml = S.stevner.find((x) => x.nr && x.nr === ny.nr)
  if (gml) {
    // samme stevnenummer: planen erstattes (runder, avvik og rundekort blir liggende)
    ny.skift = gml.skift || []; ny.rundekort = gml.rundekort || {}
    ;(gml.dager || []).filter((d) => !ny.dager.some((x) => x.dato === d.dato) && ny.skift.some((s) => s.dato === d.dato))
      .forEach((d) => ny.dager.push({ id: uid(), dato: d.dato, ukedag: d.ukedag, info: d.info || '', steder: [] }))
    ny.dager.sort((a, b) => a.dato.localeCompare(b.dato))
    slett('stevne', { id: gml.id })
    S.stevner.splice(S.stevner.indexOf(gml), 1, ny)
    lagreHeleStevnet(ny)
    ;[...S.runder, ...S.arkiv].filter((r) => r.stevneId === gml.id).forEach((r) => { r.stevneId = ny.id; upsertRundeHode(r) })
  } else { S.stevner.push(ny); lagreHeleStevnet(ny) }
  S.valgtStevne = ny.id
  return ny
}

/** Rundekort (kontrollskift) for et stevne. Kan gjentas: skiftene erstattes, planen og rundene blir liggende. */
export function importerRundekort(rk) {
  if (!ansvarlig()) return null
  let st = S.stevner.find((x) => (rk.nr ? x.nr === rk.nr : x.navn === rk.navn))
  const datoer = [...new Set(rk.skift.map((s) => s.dato))].sort()
  const nyDag = (d) => ({ id: uid(), dato: d, ukedag: ukedag(d), info: '', steder: [] })
  if (!st) {
    S.stevner.push({ id: uid(), nr: rk.nr, navn: rk.navn, kilde: 'Rundekort uten dagsplan', qa: [], skift: [], rundekort: {}, dager: datoer.map(nyDag) })
    st = S.stevner[S.stevner.length - 1]
    lagreHeleStevnet(st)
  } else {
    // dager som mangler i planen (f.eks. nyttårsnatt) legges til
    datoer.filter((d) => !st.dager.some((x) => x.dato === d)).forEach((d) => { const dag = nyDag(d); st.dager.push(dag); upsert('stevne_dag', rad.dag(st, dag)) })
    st.dager.sort((a, b) => a.dato.localeCompare(b.dato))
  }
  st.skift = rk.skift; st.rundekort = rk.kort
  upsert('stevne', rad.stevne(st))
  S.valgtStevne = st.id
  return st
}

export function leggTilStevne(st) { if (!ansvarlig()) return; S.stevner.push(st); lagreHeleStevnet(st); S.valgtStevne = st.id }

export function slettStevne(st) {
  if (!ansvarlig()) return
  S.stevner.splice(S.stevner.indexOf(st), 1)
  slett('stevne', { id: st.id })
  // rundene står igjen uten stevne, som i databasen
  ;[...S.runder, ...S.arkiv].filter((r) => r.stevneId === st.id).forEach((r) => { r.stevneId = null })
  S.valgtStevne = S.stevner[0]?.id || null
}

// dagsplanen endres bare av IK-mat-ansvarlig; for andre er stedene bare til å se på
export function lagreSted(st, dag, s) { if (!ansvarlig()) return; upsert('plan_sted', rad.sted(dag, s, dag.steder.indexOf(s))) }
export function leggTilSted(st, dag, s) { if (!ansvarlig()) return; dag.steder.push(s); lagreSted(st, dag, s) }
export function fjernSted(st, dag, s) { if (!ansvarlig()) return; dag.steder.splice(dag.steder.indexOf(s), 1); slett('plan_sted', { id: s.id }) }
export function kopierDag(st, dag, fra) {
  if (!ansvarlig()) return
  dag.steder.forEach((s) => slett('plan_sted', { id: s.id }))
  dag.steder = fra.steder.map((s) => ({ ...JSON.parse(JSON.stringify(s)), id: uid() }))
  dag.steder.forEach((s, n) => upsert('plan_sted', rad.sted(dag, s, n)))
}

/* ---------- RUNDE ---------- */
function upsertRundeHode(r) { upsert('runde', rad.runde(r)) }

function nyRunde({ tpl, dato, stevne, steder, kontrollor }) {
  return {
    id: uid(), tpl, dato, event: stevne ? stevne.navn : 'Uten stevne', stevneId: stevne?.id || null, kontrollor, last: false, lastTid: null, opprettet: new Date().toISOString(),
    steder: steder.map((s) => ({
      id: uid(), planStedId: s.fraPlan ? s.id : null, ferdig: false, tid: null, svar: {},
      def: { navn: s.navn, items: sjekkpunkter(s), tider: s.tider || '', vindu: s.vindu || '', notes: s.notes || [] },
    })),
  }
}
function registrer(r) {
  S.runder.unshift(r); S.aktiv = r.id; S.navn = r.kontrollor
  upsertRundeHode(r)
  r.steder.forEach((rs, n) => upsert('runde_sted', rad.rundeSted(r, rs, n)))
  return r
}
export function startRunde(args) { return registrer(nyRunde(args)) }

/** «Dagens steder»: sjekklisten åpnes som utkast. Ingenting lagres, og ingen ser «Pågår», før man svarer på noe (bekreftUtkast). */
export function lagUtkast(args) { app.utkast = nyRunde(args); return app.utkast }
export function bekreftUtkast(r) {
  if (!r || S.runder.some((x) => x.id === r.id)) return r
  registrer(toRaw(r))
  if (app.utkast?.id === r.id) app.utkast = null
  return r
}

/** Kontrollskift fra rundekortet: stasjonene er ruten på kortet, i rekkefølge. */
export function startSkift({ stevne, skift, kontrollor }) {
  const r = {
    id: uid(), tpl: 'skift', dato: skift.dato, event: stevne.navn, stevneId: stevne.id, kontrollor, last: false, lastTid: null, opprettet: new Date().toISOString(),
    skift: skiftHode(skift, stevne.rundekort),
    steder: skiftSteder(skift, stevne.rundekort).map((def) => ({ id: uid(), planStedId: null, ferdig: false, tid: null, svar: {}, def })),
  }
  return registrer(r)
}

export function settSvar(r, rs, i, patch) {
  if (r.last) return
  const a = { ...(rs.svar[i] || {}), ...patch }
  if (patch.photo === undefined && 'photo' in patch) { delete a.photo; delete a.fotoPath }
  rs.svar[i] = a
  upsert('svar', rad.svar(rs, i, a, app.flereBilder === true), `${rs.id}:${i}`)
}

/** Nytt bilde for et punkt. Kan databasen flere bilder, legges det til; ellers erstatter det bildet som før. */
let fotoTeller = 0
export function settFoto(r, rs, i, dataUrl) {
  const nytt = { photo: dataUrl }
  if (app.modus === 'sky') {
    nytt.fotoPath = `${r.id}/${rs.id}_${i}_${Date.now()}_${++fotoTeller}.jpg`
    leggIKo({ kind: 'foto', path: nytt.fotoPath, data: dataUrl })
  }
  const flere = app.modus !== 'sky' || app.flereBilder === true
  settSvar(r, rs, i, bildePatch(flere ? [...alleBilder(rs.svar[i]), nytt] : [nytt]))
}

/** Stedet er ferdig kontrollert: lås svarene for stedet, registrer avvik. */
export function fullforSted(r, rs) {
  rs.ferdig = true
  rs.tid = rs.tid || nowTime()
  upsert('runde_sted', rad.rundeSted(r, rs, r.steder.indexOf(rs)))
  const nye = problemer(rs.def.items, rs.svar)
  // eksisterende åpne avvik for stedet: behold id når samme punkt, slett de som ikke lenger gjelder
  const gamle = S.avvik.filter((a) => a.rs === rs.id && a.status === 'åpen')
  gamle.filter((a) => !nye.some((p) => p.i === a.i)).forEach((a) => { S.avvik.splice(S.avvik.indexOf(a), 1); slett('avvik', { id: a.id }) })
  nye.forEach((p) => {
    let a = gamle.find((x) => x.i === p.i)
    if (!a) { a = { id: uid(), runde: r.id, rs: rs.id, status: 'åpen', tiltak: '' }; S.avvik.push(a) }
    Object.assign(a, { navn: rs.def.navn, i: p.i, lvl: p.lvl, tekst: p.tekst, verdi: p.verdi, krav: p.krav || '', notat: (rs.svar[p.i] || {}).note || '', dato: r.dato, tid: rs.tid, av: r.kontrollor })
    upsert('avvik', rad.avvik(a))
  })
  return nye
}

export function lasRunde(r) {
  r.last = true; r.lastTid = nowTime(); S.aktiv = null
  loggPaaEnheten(r, 'låst', r.kontrollor)
  upsertRundeHode(r)
  planleggSynk(100)
}

/** Historikken føres av databasen (0005). Dette er kopien på enheten: for lokal modus og til den er synkronisert. */
function loggPaaEnheten(r, hendelse, navn, grunn = '') { r.logg = [...(r.logg || []), { tid: new Date().toISOString(), hendelse, navn, grunn }] }

/** Gå ut av runden uten å låse den: den står åpen og kan fortsettes fra oversikten. */
export function forlatRunde() { S.aktiv = null }
/** Fortsett en påbegynt runde (også en som er startet på en annen enhet). */
export function fortsettRunde(r) { if (r && !r.last) S.aktiv = r.id }

export const finnRunde = (id) => S.runder.find((x) => x.id === id) || S.arkiv.find((x) => x.id === id)

/** Slette = flytte til arkivet, på alle enheter. Runden, svarene, bildene og avvikene blir liggende og kan hentes tilbake. */
export function slettRunde(r, { navn, grunn }) {
  // låste runder: bare IK-mat-ansvarlig
  if (!kanSletteRunde(r)) return false
  const avvik = S.avvik.filter((a) => a.runde === r.id)
  loggPaaEnheten(r, 'slettet', navn, grunn)
  S.runder = S.runder.filter((x) => x.id !== r.id)
  S.avvik = S.avvik.filter((a) => a.runde !== r.id)
  if (S.aktiv === r.id) S.aktiv = null
  const slettet = new Date().toISOString()
  S.arkiv.unshift({ ...r, slettet: { tid: slettet, navn, grunn }, avvik })
  upsert('runde', { ...rad.runde(r), slettet, slettet_navn: navn, slettet_grunn: grunn })
  return true
}

/** Fra arkivet og tilbake til rapportene. */
export function hentTilbake(r, navn) {
  if (!ansvarlig()) return false
  const { slettet, avvik, ...runde } = r
  loggPaaEnheten(runde, 'hentet tilbake', navn)
  S.arkiv = S.arkiv.filter((x) => x.id !== r.id)
  S.runder.unshift(runde)
  S.avvik.push(...(avvik || []))
  // databasen fører navnet i historikken og tømmer feltet etterpå
  upsert('runde', { ...rad.runde(runde), slettet: null, slettet_navn: navn, slettet_grunn: null })
  return true
}

/* ---------- AVVIK ---------- */
export function lagreAvvik(a) { upsert('avvik', rad.avvik(a)) }
export function lukkAvvik(a) { a.status = 'lukket'; a.lukket = today(); lagreAvvik(a) }

/* ---------- innlogging ---------- */
export async function loggInn(epost, passord) {
  const { error } = await sb.auth.signInWithPassword({ email: epost, password: passord })
  if (error) throw error
}
export async function sendKode(epost) {
  const { error } = await sb.auth.signInWithOtp({ email: epost, options: { shouldCreateUser: false, emailRedirectTo: window.location.origin } })
  if (error) throw error
}
export async function bekreftKode(epost, kode) {
  const { error } = await sb.auth.verifyOtp({ email: epost, token: kode, type: 'email' })
  if (error) throw error
}
export async function loggUt() {
  await synk()
  if ((app.ko.length || app.avvist.length) && !confirm('Noen endringer er ikke lagret i databasen ennå. Logge ut likevel? De blir liggende på enheten.')) return
  await sb.auth.signOut()
}
