// Test des Imports (Tagesplan + Rundekort) über mehrere Geräte hinweg, gegen eine nachgestellte
// Supabase-Daten-API, die die Zeilen wirklich speichert (Einfügen/Ändern, Löschen mit Kaskade, Lesen).
// Aufruf im App-Ordner: node tests/test_import.mjs [Ordner mit _plan_model.json und rundekort_*.json]
// Ohne Angabe werden die lokalen Kopien in testdata/_lokal benutzt (nicht im Repository).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const appDir = path.resolve(path.join(import.meta.dirname, '..'))
const dataDir = path.resolve(process.argv[2] || path.join(appDir, 'testdata/_lokal'))
const planFil = path.join(dataDir, '_plan_model.json')
const kortFil = fs.existsSync(dataDir) ? fs.readdirSync(dataDir).filter((n) => /^rundekort_.*\.json$/.test(n)).map((n) => path.join(dataDir, n))[0] : null
if (!fs.existsSync(planFil) || !kortFil) { console.log(`Übersprungen: _plan_model.json / rundekort_*.json nicht gefunden in ${dataDir}`); process.exit(0) }
const les = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''))

/* ---------- nachgestellte Datenbank ---------- */
const db = { stevne: new Map(), stevne_dag: new Map(), plan_sted: new Map(), runde: new Map(), runde_sted: new Map(), svar: new Map(), avvik: new Map() }
const pk = { svar: (r) => `${r.runde_sted_id}|${r.idx}` }
const standard = { stevne: () => ({ skift: [], rundekort: {}, qa: [] }) }
let lopenr = 0
function slettRad(tabell, id) {
  if (!db[tabell].delete(id)) return
  if (tabell === 'stevne') {
    for (const d of [...db.stevne_dag.values()]) if (d.stevne_id === id) slettRad('stevne_dag', d.id)
    for (const r of db.runde.values()) if (r.stevne_id === id) r.stevne_id = null
  }
  if (tabell === 'stevne_dag') for (const s of [...db.plan_sted.values()]) if (s.dag_id === id) db.plan_sted.delete(s.id)
}
const server = http.createServer((req, res) => {
  let roh = ''
  req.on('data', (c) => { roh += c })
  req.on('end', () => {
    const u = new URL(req.url, 'http://x')
    const tabell = (u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/) || [])[1]
    const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)) }
    if (!tabell || !db[tabell]) return json(404, {})
    if (req.method === 'GET') return json(200, [...db[tabell].values()].sort((a, b) => (a._nr || 0) - (b._nr || 0)))
    if (req.method === 'POST') {
      for (const rad of [].concat(JSON.parse(roh))) {
        const id = pk[tabell] ? pk[tabell](rad) : rad.id
        // Fremdschlüssel wie in der echten Datenbank
        if (tabell === 'stevne_dag' && !db.stevne.has(rad.stevne_id)) return json(409, { code: '23503', message: 'insert or update on table "stevne_dag" violates foreign key constraint' })
        if (tabell === 'plan_sted' && !db.stevne_dag.has(rad.dag_id)) return json(409, { code: '23503', message: 'insert or update on table "plan_sted" violates foreign key constraint' })
        // on conflict do update: nur die gesendeten Spalten ändern sich, sonst gelten Bestand bzw. Standardwerte
        db[tabell].set(id, { ...(standard[tabell]?.() || {}), _nr: ++lopenr, ...(db[tabell].get(id) || {}), ...rad })
      }
      return json(201)
    }
    if (req.method === 'DELETE') {
      const id = (u.searchParams.get('id') || '').replace(/^eq\./, '')
      slettRad(tabell, id)
      return json(204)
    }
    json(405, {})
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

/* ---------- Umgebung wie im Browser ---------- */
let lager = new Map()
globalThis.localStorage = { getItem: (k) => (lager.has(k) ? lager.get(k) : null), setItem: (k, v) => lager.set(k, String(v)), removeItem: (k) => lager.delete(k) }
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true })
process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${server.address().port}`
process.env.VITE_SUPABASE_ANON_KEY = 'test-nokkel'

const vite = await import(pathToFileURL(path.join(appDir, 'node_modules/vite/dist/node/index.js')).href)
const vs = await vite.createServer({ root: appDir, configFile: path.join(appDir, 'vite.config.js'), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
const vent = (ms) => new Promise((r) => setTimeout(r, ms))
// Vue einmal ohne «document» laden (sonst hält es die Attrappe für einen echten Browser), danach die Attrappen für start()
await vs.ssrLoadModule('/src/data/store.js')
globalThis.window = { addEventListener() {}, scrollTo() {}, location: { origin: 'http://localhost', href: 'http://localhost/', hash: '', search: '' } }
globalThis.document = { addEventListener() {}, visibilityState: 'visible' }

/** Ein neues Gerät: leerer Gerätespeicher, App frisch geladen, Stand aus der Datenbank geholt. */
async function nyttApparat() {
  await vent(700)                      // verzögertes Speichern des vorigen Geräts abwarten
  lager = new Map()
  for (const m of vs.moduleGraph.idToModuleMap.values()) vs.moduleGraph.invalidateModule(m)
  const st = await vs.ssrLoadModule('/src/data/store.js')
  const plan = await vs.ssrLoadModule('/src/lib/plan.js')
  const rk = await vs.ssrLoadModule('/src/lib/rundekort.js')
  await st.start()
  // die Anmeldung meldet ohne echte Sitzung «niemand angemeldet»; für den Test gilt das Gerät als angemeldet
  // Plan und Rundekort importiert nur IK-mat-ansvarlig
  const innlogget = () => { st.app.bruker = { id: 'test', app_metadata: { ansvarlig: true } } }
  await vent(50); innlogget()
  await st.oppdaterFraSky()
  return {
    st,
    importerPlan: () => st.importerStevne(plan.importerPlan(les(planFil))),
    importerKort: () => st.importerRundekort(rk.importerRundekortFil(les(kortFil))),
    ferdig: async () => { innlogget(); await st.synk(); if (st.app.ko.length || st.app.avvist.length) throw new Error(`nicht alles gespeichert: wartend ${st.app.ko.length}, abgelehnt ${st.app.avvist.map((a) => a.tekst).join(' · ')}`) },
  }
}
const tomDb = () => { for (const t of Object.values(db)) t.clear() }
const stand = () => {
  const s = [...db.stevne.values()]
  const dager = [...db.stevne_dag.values()], steder = [...db.plan_sted.values()]
  return {
    stevner: s.length, skift: s.map((x) => x.skift.length).join('+'), kort: s.map((x) => Object.keys(x.rundekort).length > 0).join('+'),
    dager: dager.length, steder: steder.length,
    lose: dager.filter((d) => !db.stevne.has(d.stevne_id)).length + steder.filter((p) => !db.stevne_dag.has(p.dag_id)).length,
  }
}
let feil = 0
const sjekk = (navn, ok, detalj = '') => { if (!ok) feil++; console.log(`${ok ? 'ok  ' : 'FEIL'}  ${navn}${ok || !detalj ? '' : '  → ' + detalj}`) }
const forventet = { skift: les(kortFil).skift.length, dager: null, steder: null }
const erKomplett = (s) => s.stevner === 1 && s.skift === String(forventet.skift) && s.kort === 'true' && s.dager === forventet.dager && s.steder === forventet.steder && s.lose === 0

/* ---------- 0 · Bezugsgrößen: nur der Tagesplan ---------- */
console.log(`Dateien: ${path.basename(planFil)} + ${path.basename(kortFil)} (${forventet.skift} Schichten)`)
let a = await nyttApparat()
a.importerPlan(); await a.ferdig()
forventet.dager = stand().dager; forventet.steder = stand().steder
console.log(`\n0 · nur Tagesplan → ${JSON.stringify(stand())}`)
sjekk('1 Stevne mit Tagen und Orten, noch ohne Schichten', stand().stevner === 1 && stand().skift === '0' && forventet.steder > 0)

/* ---------- 1 · Schichten nachträglich, von einem anderen Gerät ---------- */
console.log('\n1 · Tagesplan ist in der Datenbank, anderes Gerät importiert nur die Rundekort-Datei')
a = await nyttApparat()
sjekk('Gerät hat den Tagesplan aus der Datenbank geladen', a.st.S.stevner.length === 1 && a.st.S.stevner[0].dager.reduce((n, d) => n + d.steder.length, 0) === forventet.steder)
a.importerKort(); await a.ferdig()
console.log('   Datenbank:', JSON.stringify(stand()))
sjekk('1 Stevne mit allen Schichten, Tagesplan unverändert', erKomplett(stand()))

/* ---------- 2 · erst Rundekort, dann Tagesplan von einem anderen Gerät ---------- */
console.log('\n2 · erst nur Rundekort, dann importiert ein anderes Gerät nur den Tagesplan')
tomDb()
a = await nyttApparat()
a.importerKort(); await a.ferdig()
console.log('   nach dem Rundekort:', JSON.stringify(stand()))
a = await nyttApparat()
sjekk('Gerät hat die Schichten aus der Datenbank geladen', a.st.S.stevner[0]?.skift.length === forventet.skift)
a.importerPlan(); await a.ferdig()
console.log('   nach dem Tagesplan:', JSON.stringify(stand()))
sjekk('Schichten bleiben erhalten, Tagesplan ist da', erKomplett(stand()))

/* ---------- 3 · beide Dateien zusammen ---------- */
console.log('\n3 · beide Dateien zusammen in eine leere Datenbank')
tomDb()
a = await nyttApparat()
a.importerPlan(); await vent(30); a.importerKort(); await a.ferdig()
console.log('   Datenbank:', JSON.stringify(stand()))
sjekk('1 Stevne mit Schichten und Tagesplan', erKomplett(stand()))

/* ---------- 4 · Wiederholung ---------- */
console.log('\n4 · derselbe Import noch zweimal, je von einem anderen Gerät')
for (let n = 0; n < 2; n++) { a = await nyttApparat(); a.importerPlan(); await vent(30); a.importerKort(); await a.ferdig() }
console.log('   Datenbank:', JSON.stringify(stand()))
sjekk('nichts doppelt: 1 Stevne, gleiche Zahl Tage, Orte und Schichten', erKomplett(stand()))

/* ---------- 5 · Stevne gelöscht, dann nur der Tagesplan ---------- */
console.log('\n5 · Stevne mit Schichten wird gelöscht, danach nur der Tagesplan importiert')
a = await nyttApparat()
a.st.slettStevne(a.st.S.stevner[0]); await a.ferdig()
a.importerPlan(); await a.ferdig()
console.log('   Datenbank:', JSON.stringify(stand()))
sjekk('erwartet: Schichten sind weg (sie hingen am gelöschten Stevne)', stand().stevner === 1 && stand().skift === '0' && stand().steder === forventet.steder)

console.log(`\n${feil ? feil + ' FEHLER' : 'alle Prüfungen bestanden'}`)
await vs.close(); server.close()
process.exit(feil ? 1 : 0)
