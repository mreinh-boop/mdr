// Test der Warteschlange (src/data/store.js) gegen eine nachgestellte Supabase-Daten-API.
// Aufruf im App-Ordner: node tests/test_synk.mjs   (braucht kein Supabase und kein Netz)
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const appDir = path.resolve(process.argv[2] || path.join(import.meta.dirname, '..'))
const vite = await import(pathToFileURL(path.join(appDir, 'node_modules/vite/dist/node/index.js')).href)

/* ---------- nachgestellte Daten-API ---------- */
const anfragen = []          // { metode, tabell, body }
let regler = {}              // tabell -> (body, anfrage) => { status, json, ventMs } | 'kutt'
const server = http.createServer((req, res) => {
  let roh = ''
  req.on('data', (c) => { roh += c })
  req.on('end', async () => {
    const u = new URL(req.url, 'http://x')
    const rest = u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)
    const lager = u.pathname.startsWith('/storage/v1/object/')
    const tabell = rest ? rest[1] : lager ? 'bilde' : u.pathname
    let body = null
    try { body = roh ? JSON.parse(roh) : null } catch { body = roh.length + ' Bytes' }
    const a = { metode: req.method, tabell, body }
    anfragen.push(a)
    const regel = regler[tabell]
    const svar = regel ? regel(body, a) : null
    if (svar === 'kutt') { req.socket.destroy(); return }
    if (svar?.ventMs) await new Promise((r) => setTimeout(r, svar.ventMs))
    if (svar?.status) { res.writeHead(svar.status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(svar.json || {})); return }
    if (rest && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Range': '*/0' }); res.end('[]'); return }
    if (rest) { res.writeHead(req.method === 'DELETE' ? 204 : 201); res.end(); return }
    if (lager) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ Key: 'foto/x' })); return }
    res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{}')
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = server.address().port

/* ---------- Umgebung wie im Browser, soweit store.js sie braucht ---------- */
const lager = new Map()
globalThis.localStorage = { getItem: (k) => (lager.has(k) ? lager.get(k) : null), setItem: (k, v) => lager.set(k, String(v)), removeItem: (k) => lager.delete(k) }
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true })
process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${port}`
process.env.VITE_SUPABASE_ANON_KEY = 'test-nokkel'

const vs = await vite.createServer({ root: appDir, configFile: path.join(appDir, 'vite.config.js'), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
const lastStore = async () => { const m = await vs.ssrLoadModule('/src/data/store.js'); m.app.bruker = { id: 'test', app_metadata: { ansvarlig: true } }; return m }
let st = await lastStore()

/* ---------- Hilfen ---------- */
let feil = 0
const sjekk = (navn, ok, detalj = '') => { if (!ok) feil++; console.log(`${ok ? 'ok  ' : 'FEIL'}  ${navn}${ok || !detalj ? '' : '  → ' + detalj}`) }
const vent = (ms) => new Promise((r) => setTimeout(r, ms))
const ant = (tabell, metode) => anfragen.filter((a) => a.tabell === tabell && (!metode || a.metode === metode)).length
const nullstill = async () => { await vent(900); anfragen.length = 0; regler = {} }
let teller = 0
const id = () => `00000000-0000-4000-8000-${String(++teller).padStart(12, '0')}`
const sted = (navn) => ({ id: id(), gruppe: 'kiosk', navn, tider: '', vindu: '', ubekreftet: false, aktiv: true, notes: [], kort: [], mal: null })
const stevne = (navn, steder) => ({ id: id(), nr: '', navn, kilde: 'test', qa: [], skift: [], rundekort: {}, dager: [{ id: id(), dato: '2026-12-28', ukedag: 'Mandag', info: '', steder: steder.map(sted) }] })
const avvisNavn = (navn) => (body) => (body?.navn === navn ? { status: 400, json: { code: '23514', message: 'new row for relation "plan_sted" violates check constraint', details: null, hint: null } } : null)
const lagretAvvist = () => JSON.parse(lager.get('ikmat-avvist-v1') || '[]')

/* ---------- 1 · Datenbank lehnt eine Zeile ab ---------- */
console.log('\n1 · Datenbank lehnt eine Zeile ab')
regler = { plan_sted: avvisNavn('DAARLIG') }
const s1 = stevne('Test 1', ['OK', 'DAARLIG', 'OGSAA OK'])
st.leggTilStevne(s1)
await st.synk()
sjekk('alle Vorgänge wurden gesendet (1 Stevne, 1 Tag, 3 Orte)', ant('stevne') === 1 && ant('stevne_dag') === 1 && ant('plan_sted') === 3, JSON.stringify({ stevne: ant('stevne'), dag: ant('stevne_dag'), sted: ant('plan_sted') }))
sjekk('Warteschlange ist leer', st.app.ko.length === 0, 'ko=' + st.app.ko.length)
sjekk('abgelehnter Vorgang liegt in «avvist»', st.app.avvist.length === 1 && st.app.avvist[0].op.table === 'plan_sted' && /check constraint/.test(st.app.avvist[0].tekst), JSON.stringify(st.app.avvist.map((a) => a.tekst)))
sjekk('… und ist auf dem Gerät gespeichert', lagretAvvist().length === 1 && lagretAvvist()[0].op.row.navn === 'DAARLIG')
sjekk('Zeit und Datum sind vermerkt', /^\d{4}-\d\d-\d\d$/.test(st.app.avvist[0].dato) && /^\d\d:\d\d$/.test(st.app.avvist[0].tid))
anfragen.length = 0
await st.oppdaterFraSky()
sjekk('kein Abruf aus der Datenbank, solange etwas abgelehnt ist', ant('stevne', 'GET') === 0, 'GET=' + ant('stevne', 'GET'))
sjekk('lokale Daten bleiben vollständig (3 Orte)', st.S.stevner.length === 1 && st.S.stevner[0].dager[0].steder.length === 3)

/* ---------- 2 · «Prøv igjen», nachdem die Ursache behoben ist ---------- */
console.log('\n2 · «Prøv igjen» nach behobener Ursache')
regler = {}
anfragen.length = 0
await st.provAvvistIgjen()
sjekk('abgelehnter Vorgang wurde erneut gesendet', ant('plan_sted', 'POST') === 1 && anfragen.find((a) => a.tabell === 'plan_sted')?.body?.navn === 'DAARLIG')
sjekk('«avvist» und Warteschlange sind leer', st.app.avvist.length === 0 && st.app.ko.length === 0 && lagretAvvist().length === 0)
sjekk('danach wird wieder aus der Datenbank gelesen', ant('stevne', 'GET') === 0 && (await st.oppdaterFraSky(), ant('stevne', 'GET') === 1))

/* ---------- 3 · «Prøv igjen», Ursache besteht weiter ---------- */
console.log('\n3 · «Prøv igjen», Ursache besteht weiter')
await nullstill()
regler = { plan_sted: avvisNavn('DAARLIG') }
const s3 = stevne('Test 3', ['DAARLIG'])
st.leggTilStevne(s3)
await st.synk()
await st.provAvvistIgjen()
sjekk('Vorgang bleibt in «avvist», nichts geht verloren', st.app.avvist.length === 1 && st.app.ko.length === 0)

/* ---------- 4 · Dienst nicht erreichbar (503) ---------- */
console.log('\n4 · Dienst antwortet 503 (z. B. Wartung)')
await st.forkastAvvist(); await nullstill()
regler = { stevne: () => ({ status: 503, json: { message: 'Service Unavailable' } }) }
st.leggTilStevne(stevne('Test 4', ['A', 'B']))
await st.synk()
sjekk('nichts verworfen: 4 Vorgänge warten weiter', st.app.ko.length === 4 && st.app.avvist.length === 0, `ko=${st.app.ko.length} avvist=${st.app.avvist.length}`)
sjekk('nur der erste Vorgang wurde versucht', ant('stevne') === 1 && ant('stevne_dag') === 0)
regler = {}
await st.synk()
sjekk('nach der Störung geht alles durch', st.app.ko.length === 0 && st.app.avvist.length === 0 && ant('plan_sted') === 2)

/* ---------- 5 · Sitzung abgelaufen (401) ---------- */
console.log('\n5 · Sitzung abgelaufen (401)')
await nullstill()
regler = { stevne: () => ({ status: 401, json: { code: 'PGRST301', message: 'JWT expired' } }) }
st.leggTilStevne(stevne('Test 5', ['A']))
await st.synk()
sjekk('nichts verworfen: 3 Vorgänge warten weiter', st.app.ko.length === 3 && st.app.avvist.length === 0, `ko=${st.app.ko.length} avvist=${st.app.avvist.length}`)
regler = {}
await st.synk()
sjekk('nach neuer Anmeldung geht alles durch', st.app.ko.length === 0 && st.app.avvist.length === 0)

/* ---------- 6 · kein Netz ---------- */
console.log('\n6 · Verbindung bricht ab')
await nullstill()
regler = { stevne: () => 'kutt' }
st.leggTilStevne(stevne('Test 6', ['A']))
await st.synk()
sjekk('nichts verworfen: 3 Vorgänge warten weiter', st.app.ko.length === 3 && st.app.avvist.length === 0, `ko=${st.app.ko.length} avvist=${st.app.avvist.length}`)
regler = {}
await st.synk()
sjekk('mit Netz geht alles durch', st.app.ko.length === 0 && st.app.avvist.length === 0)

/* ---------- 7 · korrigierter Eintrag ersetzt den abgelehnten ---------- */
console.log('\n7 · Korrektur ersetzt den abgelehnten Eintrag')
await nullstill()
regler = { plan_sted: avvisNavn('DAARLIG') }
const s7 = stevne('Test 7', ['DAARLIG'])
st.leggTilStevne(s7)
await st.synk()
const ort7 = st.S.stevner.find((x) => x.id === s7.id).dager[0].steder[0]
ort7.navn = 'RETTET'
st.lagreSted(s7, st.S.stevner.find((x) => x.id === s7.id).dager[0], ort7)
sjekk('alte, abgelehnte Fassung ist entfernt', st.app.avvist.length === 0 && st.app.ko.length === 1)
await st.synk()
sjekk('korrigierte Fassung ist gespeichert', st.app.ko.length === 0 && st.app.avvist.length === 0 && anfragen.filter((a) => a.tabell === 'plan_sted').at(-1)?.body?.navn === 'RETTET')

/* ---------- 8 · Löschen ersetzt den abgelehnten Eintrag ---------- */
console.log('\n8 · Löschen ersetzt den abgelehnten Eintrag')
await nullstill()
regler = { plan_sted: avvisNavn('DAARLIG') }
const s8 = stevne('Test 8', ['DAARLIG'])
st.leggTilStevne(s8)
await st.synk()
const dag8 = st.S.stevner.find((x) => x.id === s8.id).dager[0]
st.fjernSted(s8, dag8, dag8.steder[0])
sjekk('abgelehnte Fassung ist entfernt, Löschung wartet', st.app.avvist.length === 0 && st.app.ko.length === 1 && st.app.ko[0].kind === 'delete')
await st.synk()
sjekk('Löschung ist gesendet', st.app.ko.length === 0 && ant('plan_sted', 'DELETE') === 1)

/* ---------- 9 · Änderung, während die alte Fassung unterwegs ist ---------- */
console.log('\n9 · Änderung, während die alte Fassung unterwegs ist')
await nullstill()
const s9 = stevne('Test 9', ['A'])
st.leggTilStevne(s9)
await st.synk()
await nullstill()
regler = { plan_sted: () => ({ ventMs: 400 }) }
const dag9 = st.S.stevner.find((x) => x.id === s9.id).dager[0]
dag9.steder[0].tider = 'første'
st.lagreSted(s9, dag9, dag9.steder[0])
const underveis = st.synk()
await vent(150)
dag9.steder[0].tider = 'andre'
st.lagreSted(s9, dag9, dag9.steder[0])
await underveis
await vent(1500); await st.synk()
const sendt9 = anfragen.filter((a) => a.tabell === 'plan_sted').map((a) => a.body?.tider)
sjekk('beide Fassungen wurden gesendet, die neue zuletzt', sendt9.length === 2 && sendt9[0] === 'første' && sendt9[1] === 'andre', JSON.stringify(sendt9))
sjekk('Warteschlange ist leer', st.app.ko.length === 0 && st.app.avvist.length === 0)

/* ---------- 10 · «Forkast» ---------- */
console.log('\n10 · «Forkast»')
await nullstill()
regler = { plan_sted: avvisNavn('DAARLIG') }
st.leggTilStevne(stevne('Test 10', ['DAARLIG']))
await st.synk()
anfragen.length = 0
await st.forkastAvvist()
sjekk('«avvist» ist leer und vom Gerät gelöscht', st.app.avvist.length === 0 && lagretAvvist().length === 0)
sjekk('Stand wird aus der Datenbank geholt (hier: leer)', ant('stevne', 'GET') === 1 && st.S.stevner.length === 0, `GET=${ant('stevne', 'GET')} stevner=${st.S.stevner.length}`)

/* ---------- 11 · abgelehnter Eintrag übersteht einen Neustart ---------- */
console.log('\n11 · Neustart der App')
await nullstill()
regler = { plan_sted: avvisNavn('DAARLIG') }
st.leggTilStevne(stevne('Test 11', ['OK', 'DAARLIG']))
await st.synk()
await vent(500)
const vorher = { avvist: st.app.avvist.length, steder: st.S.stevner[0].dager[0].steder.length }
for (const m of vs.moduleGraph.idToModuleMap.values()) vs.moduleGraph.invalidateModule(m)
globalThis.window = { addEventListener() {}, scrollTo() {}, location: { origin: 'http://localhost', href: 'http://localhost/', hash: '', search: '' } }
globalThis.document = { addEventListener() {}, visibilityState: 'visible' }
const st2 = await vs.ssrLoadModule('/src/data/store.js')
sjekk('frische App-Instanz geladen', st2 !== st && st2.app.avvist.length === 0)
await st2.start()
st2.app.bruker = { id: 'test', app_metadata: { ansvarlig: true } }
anfragen.length = 0
await st2.oppdaterFraSky()
sjekk('abgelehnter Eintrag ist nach dem Neustart noch da', st2.app.avvist.length === 1 && vorher.avvist === 1, 'avvist=' + st2.app.avvist.length)
sjekk('lokale Daten sind nach dem Neustart noch da (2 Orte)', st2.S.stevner.length === 1 && st2.S.stevner[0].dager[0].steder.length === 2 && vorher.steder === 2)
sjekk('Datenbankstand überschreibt sie nicht', ant('stevne', 'GET') === 0)

console.log(`\n${feil ? feil + ' FEHLER' : 'alle Prüfungen bestanden'}`)
await vs.close(); server.close()
process.exit(feil ? 1 : 0)
