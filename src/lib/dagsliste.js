/* Dagens steder: alle åpne steder i dagsplanen, med forslag (nå / senere / stengt) og hva som er kontrollert.
   Hvert sted kontrolleres én gang per dag; kontrollen lagres som en runde med ett sted (erEnkel). */
import { dagStatus } from './dagstatus.js'
import { GRUPPE_REKKEFOLGE, MALER, erEnkel } from './katalog.js'
import { intervaller, isoLocal, sorterSteder, hm } from './tid.js'

/**
 * Passer det å kontrollere stedet nå? { n: 'naa' | 'senere' | 'stengt', fra } – n er null når dagen ikke er i dag.
 * Kontrolltiden er kontrollvinduet, ellers åpningstiden (kiosker: fra 30 min etter åpning).
 * Sted uten tider: kan kontrolleres når som helst. Er vinduet over, men stedet fortsatt åpent: fortsatt «nå».
 */
export function kontrollNaa(sted, dato, d = new Date()) {
  if (dato !== isoLocal(d)) return { n: null }
  const m = d.getHours() * 60 + d.getMinutes()
  const apent = intervaller(sted.tider)
  const vindu = sted.vindu ? intervaller(sted.vindu) : apent.map((i) => ({ f: i.f + (sted.gruppe === 'kiosk' ? 30 : 0), t: i.t }))
  if (!vindu.length) return { n: 'naa' }
  const iVindu = vindu.some((i) => m >= i.f && m < i.t)
  const apenNaa = apent.some((i) => m >= i.f && m < i.t)
  if (iVindu || (apenNaa && vindu.some((i) => i.f <= m))) return { n: 'naa' }
  const neste = vindu.map((i) => i.f).filter((f) => f > m).sort((a, b) => a - b)[0]
  return neste === undefined ? { n: 'stengt' } : { n: 'senere', fra: hm(neste) }
}

/** Stedene for dagen: fra dagsplanen (bare åpne), eller hele katalogen når stevnet ikke har plan. */
export function dagensSteder(stevne, dato) {
  const dag = stevne?.dager.find((x) => x.dato === dato)
  return GRUPPE_REKKEFOLGE.flatMap((g) => (dag
    ? dag.steder.filter((s) => s.gruppe === g && s.aktiv).map((s) => ({ ...s, fraPlan: true }))
    : MALER[g].stasjoner.map((s) => ({ id: s.id, gruppe: g, navn: s.navn, tider: '', vindu: '', notes: [], kort: [], mal: { tpl: g, id: s.id } }))))
}

/**
 * Listen i fanen «Runde». runder: alle runder · stevne: valgt stevne eller null · dato: dagen.
 * Gir radene fordelt på grupper, og hvilke påbegynte kontroller som står i listen (brukt).
 */
export function dagsliste({ runder, stevne, dato, naa = new Date() }) {
  const steder = dagensSteder(stevne, dato)
  const status = Object.fromEntries(GRUPPE_REKKEFOLGE.map((g) => [g, dagStatus(runder, { tpl: g, dato, stevne, steder: steder.filter((s) => s.gruppe === g) })]))
  const aapne = runder.filter((r) => !r.last && erEnkel(r) && r.dato === dato && (!stevne || r.stevneId === stevne.id || r.event === stevne.navn))
  const brukt = new Set()
  const rader = sorterSteder(steder).map((s) => {
    const paagaar = aapne.find((r) => r.tpl === s.gruppe && (r.steder[0].planStedId === s.id || r.steder[0].def.navn === s.navn)) || null
    if (paagaar) brukt.add(paagaar.id)
    return { sted: s, gjort: status[s.gruppe].gjort.get(s.id) || null, paagaar, ...kontrollNaa(s, dato, naa) }
  })
  const igjen = rader.filter((x) => !x.gjort)
  const ferdig = rader.filter((x) => x.gjort).sort((a, b) => b.gjort.tid.localeCompare(a.gjort.tid))
  return {
    rader, brukt, ferdig, igjen,
    iDag: dato === isoLocal(naa),
    naa: igjen.filter((x) => x.n === 'naa'),
    senere: igjen.filter((x) => x.n === 'senere').sort((a, b) => a.fra.localeCompare(b.fra)),
    stengt: igjen.filter((x) => x.n === 'stengt'),
    totalt: rader.length,
  }
}
