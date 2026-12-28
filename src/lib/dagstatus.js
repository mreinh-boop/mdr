/* Hva er allerede kontrollert denne dagen? Vises når man velger område og steder for en ny runde. */
import { statusFor } from './vurdering.js'

/**
 * runder: alle runder · tpl: område · dato: dagen · stevne: valgt stevne eller null · steder: stedene i området.
 * Et sted regnes som kontrollert når det er lagret i en runde samme dag. Navnet teller også,
 * fordi stedene får ny id når dagsplanen importeres på nytt.
 */
export function dagStatus(runder, { tpl, dato, stevne, steder }) {
  const rr = runder.filter((r) => r.tpl === tpl && r.dato === dato && (!stevne || r.stevneId === stevne.id || r.event === stevne.navn))
  const gjort = new Map()
  steder.forEach((s) => {
    const treff = rr.flatMap((r) => r.steder.filter((rs) => rs.ferdig && (rs.planStedId === s.id || rs.def.navn === s.navn)).map((rs) => ({ tid: rs.tid || '', av: r.kontrollor, status: statusFor(rs), runde: r.id, last: !!r.last })))
      .sort((a, b) => a.tid.localeCompare(b.tid))
    if (treff.length) gjort.set(s.id, { ...treff[treff.length - 1], antall: treff.length })
  })
  const siste = [...gjort.values()].sort((a, b) => a.tid.localeCompare(b.tid)).pop() || null
  return { gjort, siste, totalt: steder.length, ferdig: steder.length > 0 && gjort.size === steder.length, paagaar: rr.filter((r) => !r.last).map((r) => r.kontrollor) }
}
