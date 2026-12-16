// Test: Runden löschen (mehrere Geräte) und «was ist heute schon kontrolliert» (src/lib/dagstatus.js).
// Aufruf im App-Ordner: node tests/test_runder.mjs   (braucht kein Supabase und kein Netz)
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const appDir = path.resolve(path.join(import.meta.dirname, '..'))

/* ---------- nachgestellte Datenbank (speichert wirklich) ---------- */
const db = Object.fromEntries(['stevne', 'stevne_dag', 'plan_sted', 'runde', 'runde_sted', 'svar', 'avvik'].map((t) => [t, new Map()]))
let harSlettet = true
const server = http.createServer((req, res) => {
  let roh = ''
  req.on('data', (c) => { roh += c })
  req.on('end', () => {
    const u = new URL(req.url, 'http://x')
    const t = (u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/) || [])[1]
    const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)) }
    if (!db[t]) return json(404, {})
    if (req.method === 'GET') {
      if (!harSlettet && u.searchParams.get('select') === 'slettet') return json(400, { code: '42703', message: 'column runde.slettet does not exist' })
      return json(200, [...db[t].values()])
    }
    if (req.method === 'POST') {
      const rad = JSON.parse(roh); const id = t === 'svar' ? `${rad.runde_sted_id}|${rad.idx}` : rad.id
      db[t].set(id, { ...(db[t].get(id) || {}), ...rad }); return json(201)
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
  const inn = () => { st.app.bruker = { id: 'test', email } }
  inn(); await st.oppdaterFraSky()
  return { st, sky, send: async () => { inn(); await st.synk() }, hent: async () => { inn(); await st.oppdaterFraSky() } }
}
let feil = 0
const sjekk = (navn, ok, detalj = '') => { if (!ok) feil++; console.log(`${ok ? 'ok  ' : 'FEIL'}  ${navn}${ok || !detalj ? '' : '  → ' + detalj}`) }
const sted = (navn) => ({ id: crypto.randomUUID(), gruppe: 'kiosk', navn, tider: '', vindu: '', notes: [], kort: [], mal: { tpl: 'kiosk', id: 'kiosk' }, fraPlan: false })
const FELLES = 'felles@kmdr.de'

/* ---------- 1 · laufende Runde löschen, zweites Gerät arbeitet noch daran ---------- */
console.log('\n1 · laufende Runde löschen, ein anderes Gerät hat noch Antworten dazu')
const a = await apparat(FELLES)
const r1 = a.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: null, steder: [sted('A'), sted('B')], kontrollor: 'Test' })
const r2 = a.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: null, steder: [sted('C')], kontrollor: 'Test' })
await a.send()
const b = await apparat(FELLES)
sjekk('zweites Gerät sieht beide Runden', b.st.S.runder.length === 2)
a.st.S.avvik.push({ id: crypto.randomUUID(), runde: r1.id, rs: r1.steder[0].id, navn: 'A', i: 0, lvl: 'warn', tekst: 'x', dato: '2026-12-28', status: 'åpen' })
a.st.lagreAvvik(a.st.S.avvik[0])
a.st.S.aktiv = r1.id
sjekk('gemeinsamer Zugang darf laufende Runde löschen', (a.st.app.bruker = { id: 'x', email: FELLES }, a.st.kanSletteRunde(r1)))
a.st.slettRunde(r1)
sjekk('Runde und Avvik sind auf dem Gerät weg, keine Runde mehr aktiv', a.st.S.runder.length === 1 && a.st.S.avvik.length === 0 && a.st.S.aktiv === null)
await a.send()
sjekk('in der Datenbank nur markiert', !!db.runde.get(r1.id)?.slettet && !db.runde.get(r2.id)?.slettet && db.avvik.size === 1)
await a.hent()
sjekk('kommt beim Abgleich nicht zurück', a.st.S.runder.length === 1 && a.st.S.avvik.length === 0 && !a.st.app.avvist.length)
const r1b = b.st.S.runder.find((r) => r.id === r1.id)
b.st.S.aktiv = r1b.id
b.st.settSvar(r1b, r1b.steder[0], 0, { v: 'ja' }); b.st.lasRunde(r1b)
await b.hent()
sjekk('anderes Gerät: nichts abgelehnt, Runde auch dort weg', !b.st.app.avvist.length && !b.st.app.ko.length && b.st.S.runder.length === 1 && b.st.S.runder[0].id === r2.id, JSON.stringify({ avvist: b.st.app.avvist.length, ko: b.st.app.ko.length, runder: b.st.S.runder.length }))
sjekk('Markierung bleibt bestehen', !!db.runde.get(r1.id).slettet)

/* ---------- 2 · gesperrte Runde ---------- */
console.log('\n2 · gesperrte Runde')
const r2b = b.st.S.runder[0]
b.st.lasRunde(r2b); await b.send()
b.st.app.bruker = { id: 'x', email: FELLES, app_metadata: { provider: 'email' } }
sjekk('gemeinsamer Zugang darf sie nicht löschen', !b.st.kanSletteRunde(r2b))
b.st.app.bruker = { id: 'x', email: 'fornavn@kmdr.de', app_metadata: { provider: 'email', ansvarlig: true } }
sjekk('IK-mat-ansvarlig darf sie löschen (Adresse spielt keine Rolle)', b.st.kanSletteRunde(r2b))
sjekk('Datenbank mit 0003 wird erkannt', (await b.sky.dbHarSletting()) === true)
harSlettet = false
sjekk('Datenbank ohne 0003 wird erkannt', (await b.sky.dbHarSletting()) === false)
harSlettet = true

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

console.log(`\n${feil ? feil + ' FEHLER' : 'alle Prüfungen bestanden'}`)
await vs.close(); server.close()
process.exit(feil ? 1 : 0)
