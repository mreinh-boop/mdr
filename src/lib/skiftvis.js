/* Felles for de ulike visningene av et kontrollskift (samme data, ulik betjening). */
import { ref, watch } from 'vue'
import { mangler, vurderTemp } from './vurdering.js'
import { fullforSted, settSvar } from '../data/store.js'

/* Valgt visning huskes på enheten (testfase: kontrolløren kan bytte underveis). */
const NOKKEL = 'ikmat-visning'
export const visning = ref(localStorage.getItem(NOKKEL) || 'liste')
watch(visning, (v) => { try { localStorage.setItem(NOKKEL, v) } catch (e) { /* uten lagring */ } })

/** Lagre stasjonen hvis ingenting påkrevd mangler. → { mangler: [idx] } eller { avvik: antall } */
export function lagreStasjon(r, rs) {
  const m = mangler(rs.def.items, rs.svar)
  if (m.length) return { mangler: m }
  return { avvik: fullforSted(r, rs).length }
}

/** «Alt annet OK»: punkter uten svar settes til OK, «kritisk?» til Nei. */
export function settRestenOk(r, rs) {
  rs.def.items.forEach((it, i) => {
    if ((rs.svar[i] || {}).v) return
    if (it.t === 'yn') settSvar(r, rs, i, { v: 'ja' })
    if (it.t === 'crit') settSvar(r, rs, i, { v: 'nei' })
  })
}

/** Neste tilstand for avkrysningsruten: tom → OK → avvik → ikke aktuelt → tom. */
export const nesteKryss = (v) => ({ ja: 'nei', nei: 'ia', ia: null }[v] ?? 'ja')

export const VISNINGER = [
  { id: 'liste', navn: 'Liste', om: 'Stasjonsliste, én side per stasjon' },
  { id: 'steg', navn: 'Steg for steg', om: 'Ett punkt om gangen, store knapper' },
  { id: 'tidslinje', navn: 'Tidslinje', om: 'Hele skiftet på én side, etter klokka' },
  { id: 'kort', navn: 'Rundekort', om: 'Som papirkortet: tabell med OK og tall' },
  { id: 'hurtig', navn: 'Hurtig', om: 'Bare tall og avvik – resten «Alt OK»' },
]

/** Sjekkpunktene på en stasjon som grupper: ett punkt på kortet = OK-felt og/eller tallfelt. */
export function grupper(items) {
  const g = []
  items.forEach((it, i) => {
    if (it.under && g.length) { g[g.length - 1].idx.push(i); return }
    g.push({ i, tekst: it.hode || it.l, type: it.t, idx: [i] })
  })
  return g
}

export const rensTall = (v) => String(v).replace(',', '.').replace(/[^\d.\-−]/g, '').replace('−', '-')

/** Hvilke punkter i en gruppe mangler noe påkrevd (notat/bilde)? */
export const manglerI = (rs, g) => mangler(rs.def.items, rs.svar).filter((i) => g.idx.includes(i))

/** Farge for en gruppe ut fra svarene: '', 'bad' eller 'critq'. */
export function gruppeKlasse(rs, g) {
  let k = ''
  g.idx.forEach((i) => {
    const it = rs.def.items[i], a = rs.svar[i] || {}
    const d = it.t === 'temp' ? vurderTemp(it, a.v) : null
    if (d === 'crit' || (it.t === 'crit' && a.v === 'ja')) k = 'critq'
    else if (!k && (d === 'warn' || (it.t === 'yn' && a.v === 'nei'))) k = 'bad'
  })
  return k
}

/** Neste stasjon som ikke er kontrollert (etter indeks fra), ellers første åpne, ellers -1. */
export function nesteAapne(r, fra = -1) {
  const n = r.steder.findIndex((x, k) => k > fra && !x.ferdig)
  return n >= 0 ? n : r.steder.findIndex((x) => !x.ferdig)
}
