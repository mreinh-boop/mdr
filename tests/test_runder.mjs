// Test: Runden löschen, Archiv und Zurückholen (mehrere Geräte), Rechte Kontrollør / IK-mat-ansvarlig, «was ist heute schon kontrolliert» (src/lib/dagstatus.js)
// und die Liste «Dagens steder»: eine Stelle nach der anderen, jede einmal am Tag (src/lib/dagsliste.js).
// Aufruf im App-Ordner: node tests/test_runder.mjs   (braucht kein Supabase und kein Netz)
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const appDir = path.resolve(path.join(import.meta.dirname, '..'))

/* ---------- nachgestellte Datenbank (speichert wirklich) ---------- */
const db = Object.fromEntries(['stevne', 'stevne_dag', 'plan_sted', 'runde', 'runde_sted', 'svar', 'avvik', 'runde_logg'].map((t) => [t, new Map()]))
let harArkiv = true
const server = http.createServer((req, res) => {
  let roh = ''
  req.on('data', (c) => { roh += c })
  req.on('end', () => {
    const u = new URL(req.url, 'http://x')
    const t = (u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/) || [])[1]
    const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)) }
    if (!db[t]) return json(404, {})
    if (req.method === 'GET') {
      if (!harArkiv && u.searchParams.get('select') === 'slettet_grunn') return json(400, { code: '42703', message: 'column runde.slettet_grunn does not exist' })
      return json(200, [...db[t].values()])
    }
    if (req.method === 'POST') {
      const rad = JSON.parse(roh); const id = t === 'svar' ? `${rad.runde_sted_id}|${rad.idx}` : rad.id
      const gml = db[t].get(id)
      // wie der Trigger in 0005: Zurückholen leert Name und Grund
      if (t === 'runde' && gml?.slettet && rad.slettet === null) { rad.slettet_navn = null; rad.slettet_grunn = null }
      db[t].set(id, { ...(gml || {}), ...rad }); return json(201)
    }
    json(204)
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

let lager = new Map()
globalThis.localStorage = { getItem: (k) => (lager.has(k) ? lager.get(k) : null), setItem: (k, v) => lager.set(k, String(v)), removeItem: (k) => lager.delete(k) }
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true })
process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${server.address().port}`
process.env.VITE_SUPABASE_ANON_KEY = 'test-nokkel'
const vite = await import(pathToFileURL(path.join(appDir, 'node_modules/vite/dist/node/index.js')).href)
const vs = await vite.createServer({ root: appDir, configFile: path.join(appDir, 'vite.config.js'), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
const vent = (ms) => new Promise((r) => setTimeout(r, ms))
await vs.ssrLoadModule('/src/data/store.js')
globalThis.window = { addEventListener() {}, scrollTo() {}, location: { origin: 'http://localhost', href: 'http://localhost/', hash: '', search: '' } }
globalThis.document = { addEventListener() {}, visibilityState: 'visible' }

/** Neues Gerät mit leerem Speicher; die Bedienung der einzelnen Geräte läuft nacheinander. */
async function apparat(email) {
  await vent(700); lager = new Map()
  for (const m of vs.moduleGraph.idToModuleMap.values()) vs.moduleGraph.invalidateModule(m)
  const st = await vs.ssrLoadModule('/src/data/store.js')
  const sky = await vs.ssrLoadModule('/src/data/sky.js')
  await st.start(); await vent(50)
  // LEDER = IK-mat-ansvarlig (markiert), alle anderen = gemeinsamer Zugang der Kontrollører
  const inn = () => { st.app.bruker = { id: 'test', email, app_metadata: email === LEDER ? { ansvarlig: true } : {} } }
  inn(); await st.oppdaterFraSky()
  return { st, sky, send: async () => { inn(); await st.synk() }, hent: async () => { inn(); await st.oppdaterFraSky() } }
}
let feil = 0
const sjekk = (navn, ok, detalj = '') => { if (!ok) feil++; console.log(`${ok ? 'ok  ' : 'FEIL'}  ${navn}${ok || !detalj ? '' : '  → ' + detalj}`) }
const sted = (navn) => ({ id: crypto.randomUUID(), gruppe: 'kiosk', navn, tider: '', vindu: '', notes: [], kort: [], mal: { tpl: 'kiosk', id: 'kiosk' }, fraPlan: false })
const FELLES = 'felles@kmdr.de'
const LEDER = 'test-ansvarlig@kmdr.de'

/* ---------- 1 · laufende Runde löschen, zweites Gerät arbeitet noch daran ---------- */
console.log('\n1 · laufende Runde löschen, ein anderes Gerät hat noch Antworten dazu')
const a = await apparat(LEDER)
const r1 = a.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: null, steder: [sted('A'), sted('B')], kontrollor: 'Test' })
const r2 = a.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: null, steder: [sted('C')], kontrollor: 'Test' })
await a.send()
const b = await apparat(LEDER)
sjekk('zweites Gerät sieht beide Runden', b.st.S.runder.length === 2)
a.st.S.avvik.push({ id: crypto.randomUUID(), runde: r1.id, rs: r1.steder[0].id, navn: 'A', i: 0, lvl: 'warn', tekst: 'x', dato: '2026-12-28', status: 'åpen' })
a.st.lagreAvvik(a.st.S.avvik[0])
a.st.S.aktiv = r1.id
a.st.slettRunde(r1, { navn: 'Kari', grunn: 'Testrunde' })
sjekk('Runde und Avvik sind auf dem Gerät weg, keine Runde mehr aktiv', a.st.S.runder.length === 1 && a.st.S.avvik.length === 0 && a.st.S.aktiv === null)
sjekk('sie liegt mit Avvik, Name und Grund im Archiv', a.st.S.arkiv.length === 1 && a.st.S.arkiv[0].avvik.length === 1 && a.st.S.arkiv[0].slettet.navn === 'Kari' && a.st.S.arkiv[0].slettet.grunn === 'Testrunde')
await a.send()
sjekk('in der Datenbank nur markiert, mit Name und Grund', !!db.runde.get(r1.id)?.slettet && db.runde.get(r1.id).slettet_navn === 'Kari' && db.runde.get(r1.id).slettet_grunn === 'Testrunde' && !db.runde.get(r2.id)?.slettet && db.avvik.size === 1)
await a.hent()
sjekk('kommt beim Abgleich nicht zurück', a.st.S.runder.length === 1 && a.st.S.avvik.length === 0 && !a.st.app.avvist.length)
const r1b = b.st.S.runder.find((r) => r.id === r1.id)
b.st.S.aktiv = r1b.id
b.st.settSvar(r1b, r1b.steder[0], 0, { v: 'ja' }); b.st.lasRunde(r1b)
await b.hent()
sjekk('anderes Gerät: nichts abgelehnt, Runde auch dort weg', !b.st.app.avvist.length && !b.st.app.ko.length && b.st.S.runder.length === 1 && b.st.S.runder[0].id === r2.id, JSON.stringify({ avvist: b.st.app.avvist.length, ko: b.st.app.ko.length, runder: b.st.S.runder.length }))
sjekk('Markierung bleibt bestehen', !!db.runde.get(r1.id).slettet)
const r1c = b.st.S.arkiv.find((r) => r.id === r1.id)
sjekk('anderes Gerät sieht sie im Archiv, samt der späten Antwort und dem Avvik', r1c?.steder[0].svar[0]?.v === 'ja' && r1c.steder.length === 2 && r1c.avvik.length === 1 && r1c.slettet.navn === 'Kari' && r1c.slettet.grunn === 'Testrunde', JSON.stringify(r1c?.slettet))

/* ---------- 2 · gesperrte Runde: ins Archiv und zurück ---------- */
console.log('\n2 · gesperrte Runde ins Archiv und zurück')
const r2b = b.st.S.runder[0]
b.st.settSvar(r2b, r2b.steder[0], 0, { v: 'nei', note: 'merknad' })
b.st.S.avvik.push({ id: crypto.randomUUID(), runde: r2b.id, rs: r2b.steder[0].id, navn: 'C', i: 0, lvl: 'crit', tekst: 'y', dato: '2026-12-28', status: 'åpen' })
b.st.lagreAvvik(b.st.S.avvik.at(-1))
b.st.lasRunde(r2b); await b.send()
b.st.slettRunde(b.st.S.runder[0], { navn: 'Ola', grunn: 'Registrert to ganger' }); await b.hent()
sjekk('fertige Runde lässt sich löschen und liegt im Archiv', !b.st.S.runder.length && !b.st.S.avvik.length && b.st.S.arkiv.length === 2 && b.st.S.arkiv[0].id === r2.id && b.st.S.arkiv[0].last)
sjekk('Bericht findet sie auch im Archiv', b.st.finnRunde(r2.id)?.slettet?.navn === 'Ola')
b.st.hentTilbake(b.st.S.arkiv[0], 'Kari')
sjekk('zurückgeholt: sofort wieder da, mit Avvik', b.st.S.runder[0]?.id === r2.id && !b.st.S.runder[0].slettet && b.st.S.avvik.length === 1 && b.st.S.arkiv.length === 1)
await b.hent()
const c = await apparat(LEDER)
const r2c = c.st.S.runder.find((r) => r.id === r2.id)
sjekk('auch auf einem neuen Gerät: unverändert gesperrt, Antwort, Notiz und Avvik da', r2c?.last && r2c.steder[0].svar[0].v === 'nei' && r2c.steder[0].svar[0].note === 'merknad' && c.st.S.avvik.length === 1 && c.st.S.arkiv.length === 1)

// offline: löschen und gleich wieder zurückholen, erst danach senden
globalThis.navigator.onLine = false
c.st.slettRunde(r2c, { navn: 'Ola', grunn: 'Testrunde' }); c.st.hentTilbake(c.st.S.arkiv[0], 'Kari')
sjekk('offline führt das Gerät den Verlauf selbst', c.st.finnRunde(r2.id).logg.map((l) => `${l.hendelse}:${l.navn}:${l.grunn}`).join() === 'slettet:Ola:Testrunde,hentet tilbake:Kari:', JSON.stringify(c.st.finnRunde(r2.id).logg))
globalThis.navigator.onLine = true
await c.hent()
sjekk('offline gelöscht und zurückgeholt: am Ende ist sie da', c.st.S.runder.some((r) => r.id === r2.id) && !db.runde.get(r2.id).slettet && c.st.S.arkiv.length === 1 && !c.st.app.avvist.length)

// Stevne neu importiert: auch archivierte Runden behalten die Zuordnung
const st1 = { id: crypto.randomUUID(), nr: '1', navn: 'Stevne', dager: [], qa: [] }
c.st.leggTilStevne(st1)
const r3 = c.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: st1, steder: [sted('D')], kontrollor: 'Test' })
c.st.slettRunde(r3, { navn: 'Ola', grunn: 'Testrunde' })
c.st.importerStevne({ id: crypto.randomUUID(), nr: '1', navn: 'Stevne', dager: [], qa: [] }); await c.send()
sjekk('neuer Planimport: archivierte Runde hängt am neuen Stevne und bleibt gelöscht', db.runde.get(r3.id).stevne_id === c.st.S.stevner[0].id && !!db.runde.get(r3.id).slettet)

/* ---------- 2b · Runde verlassen und weitermachen ---------- */
console.log('\n2b · Runde verlassen, Übersicht, weitermachen')
const r4 = c.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: null, steder: [sted('E'), sted('F')], kontrollor: 'Test' })
c.st.settSvar(r4, r4.steder[0], 0, { v: 'ja' })
c.st.S.plass[r4.id] = { si: 1, pi: 2 }
c.st.forlatRunde(); await c.send()
sjekk('verlassen: keine aktive Runde, Runde bleibt offen mit Antwort', c.st.S.aktiv === null && !c.st.finnRunde(r4.id).last && c.st.finnRunde(r4.id).steder[0].svar[0]?.v === 'ja' && db.runde.get(r4.id).last === false)
c.st.fortsettRunde(c.st.finnRunde(r4.id))
sjekk('weitermachen: dieselbe Runde ist wieder aktiv', c.st.S.aktiv === r4.id)
c.st.forlatRunde(); await vent(700)
const cache4 = JSON.parse(lager.get('ikmat-v1') || '{}')
sjekk('Stelle in der Runde bleibt auf dem Gerät gespeichert', cache4.plass?.[r4.id]?.si === 1 && cache4.plass?.[r4.id]?.pi === 2, JSON.stringify(cache4.plass))
c.st.fortsettRunde({ ...c.st.finnRunde(r4.id), last: true })
sjekk('gesperrte Runde lässt sich nicht fortsetzen', c.st.S.aktiv === null)
const e = await apparat(LEDER)
sjekk('anderes Gerät sieht die offene Runde und kann sie fortsetzen', e.st.S.runder.some((r) => r.id === r4.id && !r.last) && (e.st.fortsettRunde(e.st.finnRunde(r4.id)), e.st.S.aktiv === r4.id))

sjekk('Datenbank mit 0005 wird erkannt', (await b.sky.dbHarArkiv()) === true)
harArkiv = false
sjekk('Datenbank ohne 0005 wird erkannt', (await b.sky.dbHarArkiv()) === false)
harArkiv = true
/* ---------- 2c · Rechte: gemeinsamer Zugang (Kontrollør) ---------- */
console.log('\n2c · gemeinsamer Zugang: kontrollieren ja, Plan und Archiv nein')
const stP = { id: crypto.randomUUID(), nr: '2', navn: 'Plan', qa: [], dager: [{ id: crypto.randomUUID(), dato: '2026-12-28', ukedag: 'mandag', info: '', steder: [{ ...sted('P1'), aktiv: true }, { ...sted('P2'), aktiv: true }] }] }
e.st.leggTilStevne(stP); await e.send()
sjekk('IK-mat-ansvarlig legt einen Plan an', e.st.ansvarlig() === true && db.plan_sted.size >= 2 && !e.st.app.avvist.length)
const k = await apparat(FELLES)
sjekk('gemeinsamer Zugang ist kein IK-mat-ansvarlig', k.st.ansvarlig() === false)
const kSt = k.st.S.stevner.find((x) => x.id === stP.id), kDag = kSt?.dager[0]
sjekk('sieht den Plan', kDag?.steder.length === 2)
const antallSteder = db.plan_sted.size
kDag.steder[0].aktiv = false; k.st.lagreSted(kSt, kDag, kDag.steder[0])
k.st.leggTilSted(kSt, kDag, sted('P3'))
k.st.fjernSted(kSt, kDag, kDag.steder[1])
k.st.kopierDag(kSt, kDag, { steder: [] })
k.st.leggTilStevne({ id: crypto.randomUUID(), nr: '', navn: 'Neu', qa: [], dager: [] })
const importRes = k.st.importerStevne({ id: crypto.randomUUID(), nr: '2', navn: 'Plan', dager: [], qa: [] })
k.st.slettStevne(kSt)
await k.send()
sjekk('ändert, ergänzt, entfernt, importiert und löscht nichts am Plan', importRes === null && k.st.S.stevner.length === e.st.S.stevner.length && kDag.steder.length === 2 && db.plan_sted.size === antallSteder && db.stevne.has(stP.id) && !k.st.app.ko.length && !k.st.app.avvist.length, JSON.stringify({ stevner: k.st.S.stevner.length, steder: kDag.steder.length, db: db.plan_sted.size, vorher: antallSteder }))
const rk1 = k.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: kSt, steder: [kDag.steder[0]], kontrollor: 'Kontrollør' })
k.st.settSvar(rk1, rk1.steder[0], 0, { v: 'ja' })
sjekk('darf eine offene Runde löschen', k.st.kanSletteRunde(rk1) && k.st.slettRunde(rk1, { navn: 'Ola', grunn: 'Startet ved en feil' }) === true && k.st.S.arkiv.some((r) => r.id === rk1.id))
const rk2 = k.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: kSt, steder: [kDag.steder[1]], kontrollor: 'Kontrollør' })
k.st.settSvar(rk2, rk2.steder[0], 0, { v: 'ja' }); k.st.lasRunde(rk2)
sjekk('darf eine gesperrte Runde nicht löschen', !k.st.kanSletteRunde(rk2) && k.st.slettRunde(rk2, { navn: 'Ola', grunn: 'Testrunde' }) === false && k.st.S.runder.some((r) => r.id === rk2.id))
sjekk('darf nichts aus dem Archiv zurückholen', k.st.hentTilbake(k.st.S.arkiv.find((r) => r.id === rk1.id), 'Ola') === false && k.st.S.arkiv.some((r) => r.id === rk1.id))
await k.send()
sjekk('in der Datenbank: offene im Archiv, gesperrte nicht, nichts abgelehnt', !!db.runde.get(rk1.id)?.slettet && db.runde.get(rk2.id)?.last === true && !db.runde.get(rk2.id)?.slettet && !k.st.app.avvist.length)
await e.hent()
sjekk('IK-mat-ansvarlig darf die gesperrte Runde löschen und zurückholen', e.st.slettRunde(e.st.finnRunde(rk2.id), { navn: 'Leder', grunn: 'Testrunde' }) === true && e.st.hentTilbake(e.st.finnRunde(rk2.id), 'Leder') === true)
k.st.app.modus = 'lokal'
sjekk('lokaler Testmodus ohne Datenbank: alle dürfen alles', k.st.ansvarlig() === true && k.st.kanSletteRunde({ last: true }))
k.st.app.modus = 'sky'

/* ---------- 3 · was ist am Tag schon kontrolliert ---------- */
console.log('\n3 · Tagesstatus je Bereich')
const { dagStatus } = await vs.ssrLoadModule('/src/lib/dagstatus.js')
const stevne = { id: 's1', navn: 'Stevne' }
const rs = (navn, tid, svar = {}, planStedId = null) => ({ planStedId, ferdig: !!tid, tid, svar, def: { navn, items: [{ t: 'yn', l: 'Rent' }] } })
const runde = (steder, mer = {}) => ({ tpl: 'kiosk', dato: '2026-12-28', stevneId: 's1', event: 'Stevne', kontrollor: 'Test', last: true, steder, ...mer })
const steder = [{ id: 'p1', navn: 'A' }, { id: 'p2', navn: 'B' }]
const status = (runder, mer = {}) => dagStatus(runder, { tpl: 'kiosk', dato: '2026-12-28', stevne, steder, ...mer })
let s = status([])
sjekk('nichts gemacht: nichts markiert', s.gjort.size === 0 && !s.ferdig && s.siste === null && !s.paagaar.length)
s = status([runde([rs('A', '10:05', { 0: { v: 'ja' } }, 'p1'), rs('B', null, {}, 'p2')])])
sjekk('eine von zwei Stellen gemacht', s.gjort.size === 1 && s.gjort.get('p1').tid === '10:05' && s.gjort.get('p1').status.c === 'ok' && !s.ferdig)
s = status([runde([rs('A', '10:05', { 0: { v: 'ja' } }, 'p1')]), runde([rs('A', '20:10', { 0: { v: 'nei' } }), rs('B', '20:15')], { kontrollor: 'Zwei', last: false })])
sjekk('zweimal kontrolliert: letzte Zeit, Anzahl, Avvik', s.gjort.get('p1').tid === '20:10' && s.gjort.get('p1').antall === 2 && s.gjort.get('p1').status.c === 'warn')
sjekk('Bereich fertig, zuletzt B von «Zwei», deren Runde noch läuft', s.ferdig && s.siste.tid === '20:15' && s.siste.av === 'Zwei' && s.paagaar.join() === 'Zwei')
sjekk('anderer Tag zählt nicht', status([runde([rs('A', '10:05')], { dato: '2026-12-29' })]).gjort.size === 0)
sjekk('anderer Bereich zählt nicht', status([runde([rs('A', '10:05')], { tpl: 'utlevering' })]).gjort.size === 0)
sjekk('anderes Stevne zählt nicht', status([runde([rs('A', '10:05')], { stevneId: 's2', event: 'Anderes' })]).gjort.size === 0)
sjekk('nach neuem Planimport (neue Ids) zählt der Name', status([runde([rs('A', '10:05', {}, 'alt')], { stevneId: null })]).gjort.size === 1)
sjekk('Bereich ohne Stellen ist nicht «fertig»', !status([], { steder: [] }).ferdig)

/* ---------- 4 · Dagens steder: Vorschlag und eine Stelle nach der anderen ---------- */
console.log('\n4 · Dagens steder: Vorschlag «nå», eine Stelle prüfen, «Ferdig»')
const { kontrollNaa, dagsliste } = await vs.ssrLoadModule('/src/lib/dagsliste.js')
const { erEnkel, rundeNavn, MALER } = await vs.ssrLoadModule('/src/lib/katalog.js')
const kl = (hm) => new Date(`2026-12-28T${hm}:00`)
const kiosk = { gruppe: 'kiosk', tider: '10:00–23:00', vindu: '' }
sjekk('Kiosk: 30 min nach Öffnung vorgeschlagen, vorher «senere fra 10:30», nach Schluss stengt',
  kontrollNaa(kiosk, '2026-12-28', kl('12:00')).n === 'naa' && kontrollNaa(kiosk, '2026-12-28', kl('10:10')).fra === '10:30' && kontrollNaa(kiosk, '2026-12-28', kl('23:30')).n === 'stengt')
const kveld = { gruppe: 'kiosk', tider: '16:00–23:30', vindu: '21:00-23:00' }
sjekk('Kontrollfenster: vorher «fra 21:00», nach dem Fenster aber noch offen weiter «nå», danach stengt',
  kontrollNaa(kveld, '2026-12-28', kl('12:00')).fra === '21:00' && kontrollNaa(kveld, '2026-12-28', kl('21:30')).n === 'naa' && kontrollNaa(kveld, '2026-12-28', kl('23:10')).n === 'naa' && kontrollNaa(kveld, '2026-12-28', kl('23:45')).n === 'stengt')
sjekk('Utlevering ohne 30-min-Aufschlag, Stelle ohne Zeiten immer «nå», anderer Tag ohne Vorschlag',
  kontrollNaa({ gruppe: 'utlevering', tider: '07:30–09:30' }, '2026-12-28', kl('07:40')).n === 'naa' && kontrollNaa({ gruppe: 'kjokken', tider: '' }, '2026-12-28', kl('03:00')).n === 'naa' && kontrollNaa(kiosk, '2026-12-29', kl('12:00')).n === null)

const ps = (id, navn, mer = {}) => ({ id, navn, gruppe: 'kiosk', tider: '10:00–23:00', vindu: '', notes: [], kort: [], aktiv: true, ...mer })
const stL = { id: 'sL', navn: 'Liste', dager: [{ dato: '2026-12-28', steder: [ps('a', 'A'), ps('b', 'B', { tider: '16:00–23:30', vindu: '21:00-23:00' }), ps('c', 'C', { aktiv: false }), ps('d', 'D', { gruppe: 'utlevering', tider: '07:30–09:30' })] }] }
const enkel = (s, mer = {}) => ({ id: 'r-' + s.id, tpl: s.gruppe, dato: '2026-12-28', stevneId: 'sL', event: 'Liste', kontrollor: 'Ola', last: true, steder: [rs(s.navn, '11:00', { 0: { v: 'nei' } }, s.id)], ...mer })
const lr = [enkel(stL.dager[0].steder[0]), enkel(stL.dager[0].steder[3], { last: false, steder: [rs('D', null, {}, 'd')] })]
let l = dagsliste({ runder: lr, stevne: stL, dato: '2026-12-28', naa: kl('12:00') })
sjekk('nur offene Stellen («Stengt» im Plan fehlt)', l.totalt === 3 && !l.rader.some((x) => x.sted.id === 'c'))
sjekk('A fertig: Uhrzeit, Name, Avvik', l.ferdig.length === 1 && l.ferdig[0].sted.id === 'a' && l.ferdig[0].gjort.tid === '11:00' && l.ferdig[0].gjort.av === 'Ola' && l.ferdig[0].gjort.status.c === 'warn' && l.ferdig[0].gjort.last)
sjekk('B später ab 21:00, D läuft (Fenster vorbei), nichts «nå»', l.senere.map((x) => x.sted.id).join() === 'b' && l.senere[0].fra === '21:00' && l.stengt.map((x) => x.sted.id).join() === 'd' && l.stengt[0].paagaar?.id === 'r-d' && !l.naa.length)
sjekk('laufende Prüfung steht in der Liste, nicht doppelt unter «Påbegynt»', l.brukt.has('r-d') && l.brukt.size === 1)
sjekk('Runde mit mehreren Stellen und Kontrollskift sind keine Einzelprüfung', erEnkel(lr[0]) && !erEnkel({ tpl: 'kiosk', steder: [{}, {}] }) && !erEnkel({ tpl: 'skift', steder: [{}] }))
l = dagsliste({ runder: lr, stevne: stL, dato: '2026-12-28', naa: kl('21:15') })
sjekk('um 21:15 wird B vorgeschlagen', l.naa.map((x) => x.sted.id).join() === 'b' && l.iDag)
l = dagsliste({ runder: lr, stevne: stL, dato: '2026-12-28', naa: new Date('2026-12-30T12:00:00') })
sjekk('anderer Tag gewählt: kein Vorschlag, nur «nicht kontrolliert» und «fertig»', !l.iDag && l.igjen.length === 2 && l.ferdig.length === 1)

// echter Ablauf am Gerät des gemeinsamen Zugangs: antippen, prüfen, «Ferdig» (= speichern und sperren)
const g = await apparat(FELLES)
const gSt = g.st.S.stevner.find((x) => x.id === stP.id)
const naaG = new Date('2026-12-28T12:00:00')
let gl = dagsliste({ runder: g.st.S.runder, stevne: gSt, dato: '2026-12-28', naa: naaG })
const p1 = gl.rader.find((x) => x.sted.navn === 'P1')
sjekk('P1 steht noch nicht unter «fertig»', !!p1 && !p1.gjort)
const re = g.st.lagUtkast({ tpl: p1.sted.gruppe, dato: '2026-12-28', stevne: gSt, steder: [p1.sted], kontrollor: 'Kari' })
sjekk('antippen öffnet nur die Checkliste für genau diese Stelle', erEnkel(re) && re.steder[0].planStedId === p1.sted.id && rundeNavn(re) === `P1 · ${MALER.kiosk.navn}` && g.st.app.utkast === re)
await g.send()
gl = dagsliste({ runder: g.st.S.runder, stevne: gSt, dato: '2026-12-28', naa: naaG })
sjekk('nur angetippt: nichts gespeichert, kein «Pågår», keine aktive Runde', !g.st.S.runder.some((r) => r.id === re.id) && !db.runde.has(re.id) && !gl.rader.find((x) => x.sted.navn === 'P1').paagaar && g.st.S.aktiv !== re.id)
g.st.bekreftUtkast(re); g.st.bekreftUtkast(re)
sjekk('erste Antwort legt die Prüfung an (einmal)', g.st.S.runder.filter((r) => r.id === re.id).length === 1 && g.st.app.utkast === null && g.st.S.aktiv === re.id)
gl = dagsliste({ runder: g.st.S.runder, stevne: gSt, dato: '2026-12-28', naa: naaG })
sjekk('während der Prüfung: «Pågår · Kari»', gl.rader.find((x) => x.sted.navn === 'P1').paagaar?.id === re.id && gl.brukt.has(re.id))
g.st.settSvar(re, re.steder[0], 0, { v: 'ja' })
g.st.fullforSted(re, re.steder[0]); g.st.lasRunde(re)
sjekk('Kontrollskift und Runde mit mehreren Stellen starten weiter sofort', g.st.startRunde({ tpl: 'kiosk', dato: '2026-12-27', stevne: null, steder: [sted('X'), sted('Y')], kontrollor: 'Kari' }) && g.st.S.runder[0].steder.length === 2)
g.st.forlatRunde()
await g.send()
gl = dagsliste({ runder: g.st.S.runder, stevne: gSt, dato: '2026-12-28', naa: naaG })
const p1f = gl.ferdig.find((x) => x.sted.navn === 'P1')
sjekk('«Ferdig»: P1 unter «fertig» mit Kari, gesperrt, in der Datenbank, nichts abgelehnt', !!p1f && p1f.gjort.av === 'Kari' && p1f.gjort.runde === re.id && p1f.gjort.last && !p1f.paagaar && db.runde.get(re.id)?.last === true && !g.st.app.avvist.length && !g.st.app.ko.length)
await e.hent()
const el = dagsliste({ runder: e.st.S.runder, stevne: e.st.S.stevner.find((x) => x.id === stP.id), dato: '2026-12-28', naa: naaG })
sjekk('anderes Gerät sieht P1 als fertig', el.ferdig.some((x) => x.sted.navn === 'P1' && x.gjort.av === 'Kari'))
sjekk('gesperrte Einzelprüfung darf der gemeinsame Zugang nicht löschen', !g.st.kanSletteRunde(re))

console.log(`\n${feil ? feil + ' FEHLER' : 'alle Prüfungen bestanden'}`)
await vs.close(); server.close()
process.exit(feil ? 1 : 0)
