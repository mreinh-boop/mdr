// Test: mehrere Bilder je Prüfpunkt (Migration 0006), auch gemischt mit Geräten und Datenbank ohne 0006; viele Bilder hintereinander (Kamera in der App); «Ikke aktuelt» bei Temperatur.
// Aufruf im App-Ordner: node tests/test_bilder.mjs   (braucht kein Supabase und kein Netz)
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const appDir = path.resolve(path.join(import.meta.dirname, '..'))

/* ---------- nachgestellte Datenbank + Bildablage (speichert wirklich) ---------- */
const db = Object.fromEntries(['stevne', 'stevne_dag', 'plan_sted', 'runde', 'runde_sted', 'svar', 'avvik', 'runde_logg'].map((t) => [t, new Map()]))
const ablage = new Set()
let har0006 = false
const server = http.createServer((req, res) => {
  let roh = ''
  req.on('data', (c) => { roh += c })
  req.on('end', () => {
    const u = new URL(req.url, 'http://x')
    const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)) }
    const bild = u.pathname.match(/^\/storage\/v1\/object\/foto\/(.+)$/)
    if (bild) { ablage.add(decodeURIComponent(bild[1])); return json(200, { Key: 'foto/' + bild[1] }) }
    const t = (u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/) || [])[1]
    if (!db[t]) return json(404, {})
    if (req.method === 'GET') {
      if (!har0006 && t === 'svar' && (u.searchParams.get('select') || '').includes('ekstra_foto')) return json(400, { code: '42703', message: 'column svar.ekstra_foto does not exist' })
      return json(200, [...db[t].values()])
    }
    if (req.method === 'POST') {
      const rad = JSON.parse(roh)
      // wie PostgREST: unbekannte Spalte → Ablehnung
      if (!har0006 && t === 'svar' && 'ekstra_foto' in rad) return json(400, { code: 'PGRST204', message: "Could not find the 'ekstra_foto' column of 'svar' in the schema cache" })
      const id = t === 'svar' ? `${rad.runde_sted_id}|${rad.idx}` : rad.id
      const gml = db[t].get(id)
      db[t].set(id, { ...(t === 'svar' && har0006 ? { ekstra_foto: [] } : {}), ...(gml || {}), ...rad }); return json(201)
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
// Bilder werden als Blob hochgeladen; in Node reicht eine kurze data-URL
const BILD = (n) => 'data:image/jpeg;base64,' + Buffer.from('bilde ' + n).toString('base64')

/** Gerät starten; neu = leerer Speicher, sonst Neustart mit dem bisherigen Speicher. */
async function apparat(neu = true) {
  await vent(700); if (neu) lager = new Map()
  for (const m of vs.moduleGraph.idToModuleMap.values()) vs.moduleGraph.invalidateModule(m)
  const st = await vs.ssrLoadModule('/src/data/store.js')
  const bilde = await vs.ssrLoadModule('/src/lib/bilde.js')
  const vurdering = await vs.ssrLoadModule('/src/lib/vurdering.js')
  await st.start(); await vent(50)
  const inn = () => { st.app.bruker = { id: 'test', email: 'felles@kmdr.de' } }
  return { st, bilde, vurdering, inn, hent: async () => { inn(); await st.oppdaterFraSky(); await vent(150) }, send: async () => { inn(); await st.synk() } }
}
let feil = 0
const sjekk = (navn, ok, detalj = '') => { if (!ok) feil++; console.log(`${ok ? 'ok  ' : 'FEIL'}  ${navn}${ok || !detalj ? '' : '  → ' + detalj}`) }
const sted = (navn) => ({ id: crypto.randomUUID(), gruppe: 'kiosk', navn, tider: '', vindu: '', notes: [], kort: [], mal: { tpl: 'kiosk', id: 'kiosk' }, fraPlan: false })
const svarRad = (rs, i) => db.svar.get(`${rs.id}|${i}`)

/* ---------- 1 · Datenbank ohne 0006: wie bisher ein Bild ---------- */
console.log('\n1 · Datenbank ohne 0006')
const a = await apparat()
await a.hent()
sjekk('Gerät erkennt: keine mehreren Bilder', a.st.app.flereBilder === false, String(a.st.app.flereBilder))
const ra = a.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: null, steder: [sted('A')], kontrollor: 'Test' })
const rsa = ra.steder[0]
a.st.settFoto(ra, rsa, 0, BILD(1)); a.st.settFoto(ra, rsa, 0, BILD(2))
sjekk('zweites Bild ersetzt das erste', a.bilde.alleBilder(rsa.svar[0]).length === 1 && rsa.svar[0].photo === BILD(2))
await a.send()
sjekk('nichts abgelehnt, Spalte ekstra_foto nicht gesendet', !a.st.app.avvist.length && !a.st.app.ko.length && !('ekstra_foto' in svarRad(rsa, 0)) && svarRad(rsa, 0).foto === rsa.svar[0].fotoPath, JSON.stringify(a.st.app.avvist.map((x) => x.tekst)))

/* ---------- 2 · nach 0006: mehrere Bilder ---------- */
console.log('\n2 · Datenbank mit 0006')
har0006 = true
await a.hent()
sjekk('laufendes Gerät merkt 0006 beim nächsten Abruf', a.st.app.flereBilder === true, String(a.st.app.flereBilder))
const b = await apparat()
await b.hent()
sjekk('Gerät erkennt: mehrere Bilder möglich', b.st.app.flereBilder === true, String(b.st.app.flereBilder))
const rb = b.st.startRunde({ tpl: 'kiosk', dato: '2026-12-28', stevne: null, steder: [sted('B')], kontrollor: 'Test' })
const rsb = rb.steder[0]
b.st.settFoto(rb, rsb, 0, BILD(1)); b.st.settFoto(rb, rsb, 0, BILD(2)); b.st.settFoto(rb, rsb, 0, BILD(3))
const lb = b.bilde.alleBilder(rsb.svar[0])
sjekk('drei Bilder in Reihenfolge', lb.length === 3 && lb.map((x) => x.photo).join() === [BILD(1), BILD(2), BILD(3)].join())
sjekk('jedes Bild hat einen eigenen Pfad', new Set(lb.map((x) => x.fotoPath)).size === 3)
await b.send()
const rad = svarRad(rsb, 0)
sjekk('alle drei Bilder hochgeladen', lb.every((x) => ablage.has(x.fotoPath)))
sjekk('Datenbank: erstes in foto, die anderen in ekstra_foto', rad.foto === lb[0].fotoPath && JSON.stringify(rad.ekstra_foto) === JSON.stringify([lb[1].fotoPath, lb[2].fotoPath]), JSON.stringify(rad))
sjekk('Pflichtbild gilt als vorhanden', b.vurdering.mangler([{ t: 'photo', l: 'Bilde' }], rsb.svar).length === 0)
await vent(700)
const cache = lager.get('ikmat-v1') || ''
sjekk('auf dem Gerät nur Pfade gespeichert, keine Bilddaten', cache.includes(lb[2].fotoPath) && !cache.includes('data:image'))

/* ---------- 3 · anderes Gerät sieht alle Bilder ---------- */
console.log('\n3 · anderes Gerät')
const c = await apparat()
await c.hent()
const rsc = c.st.S.runder.find((r) => r.id === rb.id)?.steder[0]
const lc = c.bilde.alleBilder(rsc?.svar[0])
sjekk('drei Bilder mit Pfaden in derselben Reihenfolge', lc.length === 3 && lc.map((x) => x.fotoPath).join() === lb.map((x) => x.fotoPath).join(), JSON.stringify(lc))
sjekk('alte Runde mit einem Bild bleibt unverändert', c.bilde.alleBilder(c.st.S.runder.find((r) => r.id === ra.id)?.steder[0].svar[0]).length === 1)

/* ---------- 4 · Bild entfernen ---------- */
console.log('\n4 · Bild entfernen')
c.inn()
c.st.settSvar(c.st.S.runder.find((r) => r.id === rb.id), rsc, 0, c.bilde.bildePatch(lc.slice(1)))
await c.send()
sjekk('erstes entfernt: zweites rückt nach foto', svarRad(rsb, 0).foto === lb[1].fotoPath && JSON.stringify(svarRad(rsb, 0).ekstra_foto) === JSON.stringify([lb[2].fotoPath]), JSON.stringify(svarRad(rsb, 0)))
c.st.settSvar(c.st.S.runder.find((r) => r.id === rb.id), rsc, 0, c.bilde.bildePatch([]))
await c.send()
sjekk('alle entfernt: foto leer, ekstra_foto leer', svarRad(rsb, 0).foto === null && svarRad(rsb, 0).ekstra_foto.length === 0 && !c.bilde.alleBilder(rsc.svar[0]).length, JSON.stringify(svarRad(rsb, 0)))

/* ---------- 5 · Gerät mit alter App-Fassung ---------- */
console.log('\n5 · Gerät mit alter App-Fassung')
db.svar.set(`${rsb.id}|1`, { runde_sted_id: rsb.id, idx: 1, foto: null, ekstra_foto: ['x/2.jpg', 'x/3.jpg'] })
await c.hent()
const l1 = c.bilde.alleBilder(c.st.S.runder.find((r) => r.id === rb.id).steder[0].svar[1])
sjekk('alte App hat das erste Bild entfernt: nächstes rückt auf', l1.length === 2 && l1[0].fotoPath === 'x/2.jpg' && c.st.S.runder.find((r) => r.id === rb.id).steder[0].svar[1].photo === 'x/2.jpg', JSON.stringify(l1))

/* ---------- 6 · Neustart ohne Netz ---------- */
console.log('\n6 · Neustart ohne Netz')
const d = await apparat(false)
sjekk('Gerät weiß nach Neustart noch, dass mehrere Bilder gehen', d.st.app.flereBilder === true, String(d.st.app.flereBilder))

/* ---------- 7 · Kamera in der App: viele Bilder schnell hintereinander ---------- */
console.log('\n7 · fünf Bilder direkt hintereinander (Kamera in der App)')
const e = await apparat()
await e.hent()
const re = e.st.startRunde({ tpl: 'kiosk', dato: '2026-12-29', stevne: null, steder: [sted('E')], kontrollor: 'Test' })
const rse = re.steder[0]
for (let n = 1; n <= 5; n++) e.st.settFoto(re, rse, 1, BILD(10 + n))
const le = e.bilde.alleBilder(rse.svar[1])
await e.send()
sjekk('fünf Bilder, fünf Pfade, alle hochgeladen', le.length === 5 && new Set(le.map((x) => x.fotoPath)).size === 5 && le.every((x) => ablage.has(x.fotoPath)) && svarRad(rse, 1).ekstra_foto.length === 4, JSON.stringify(svarRad(rse, 1)))
sjekk('Bild an einem Ja/Nein-Punkt ohne Pflicht: nichts fehlt', e.vurdering.mangler([{ t: 'yn', l: 'Rent?' }, { t: 'yn', l: 'Ryddig?' }], { 0: { v: 'ja' }, 1: { v: 'ja', ...rse.svar[1] } }).length === 0)

/* ---------- 8 · «Ikke aktuelt» bei Temperatur ---------- */
console.log('\n8 · «Ikke aktuelt» bei Temperatur')
const v = e.vurdering
const kjol = { t: 'temp', l: 'Kjøl', min: -1, max: 4, critMax: 7, krav: '−1 til +4 °C' }
const burger = { t: 'temp', l: 'Burger steking kjerne', min: 72, krav: '≥ 72 °C' }
sjekk('keine Bewertung, kein Avvik', v.vurderTemp(kjol, 'ia') === null && v.problemer([kjol, burger], { 0: { v: 'ia' }, 1: { v: 'ia' } }).length === 0)
sjekk('Pflichtfeld mit «Ikke aktuelt» gilt als beantwortet', v.mangler([kjol], { 0: { v: 'ia' } }).length === 0)
sjekk('leeres Feld (auch nach Zurücknehmen) fehlt weiter', v.mangler([kjol], { 0: { v: '' } }).length === 1 && v.mangler([kjol], { 0: { v: null } }).length === 1 && v.mangler([kjol], {}).length === 1)
sjekk('Messwert ersetzt «Ikke aktuelt», Grenzwert gilt wieder', v.vurderTemp(kjol, '9') === 'crit' && v.vurderTemp(burger, '70') === 'crit' && v.vurderTemp(burger, '75') === 'ok')
const r8 = e.st.startRunde({ tpl: 'kiosk', dato: '2026-12-29', stevne: null, steder: [{ ...sted('Snadder'), mal: { tpl: 'kiosk', id: 'snadder' } }], kontrollor: 'Test' })
const rs8 = r8.steder[0]
const items8 = [kjol, burger, { t: 'yn', l: 'Rent?' }]
rs8.def = { ...rs8.def, items: items8 }
e.st.settSvar(r8, rs8, 0, { v: '3' }); e.st.settSvar(r8, rs8, 1, { v: 'ia' }); e.st.settSvar(r8, rs8, 1, { note: 'Ingen burgere i dag' }); e.st.settSvar(r8, rs8, 2, { v: 'ja' })
const avvik8 = e.st.fullforSted(r8, rs8)
await e.send()
sjekk('Stelle fertig: OK, kein Avvik', avvik8.length === 0 && v.statusFor(rs8).c === 'ok', JSON.stringify(v.statusFor(rs8)))
sjekk('Datenbank: verdi «ia» mit Notiz', svarRad(rs8, 1).verdi === 'ia' && svarRad(rs8, 1).notat === 'Ingen burgere i dag', JSON.stringify(svarRad(rs8, 1)))
const f = await apparat()
await f.hent()
sjekk('anderes Gerät liest «Ikke aktuelt»', f.st.S.runder.find((r) => r.id === r8.id)?.steder[0].svar[1]?.v === 'ia')

console.log(`\n${feil ? feil + ' FEHLER' : 'alle Prüfungen bestanden'}`)
await vs.close(); server.close()
process.exit(feil ? 1 : 0)
