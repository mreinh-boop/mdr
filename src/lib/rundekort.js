/* Rundekort per kontrollskift (rundekort_*.json fra IK-MAT-generatoren).
   Fila er kilden: importen kan gjentas og erstatter da alle skift for stevnet. */

const tall = (s) => parseFloat(String(s).replace(/\s/g, '').replace(/[−–]/g, '-').replace(',', '.'))
const GRENSE_RE = /([≤≥<>])\s?([-+−]?\s?\d+(?:[.,]\d+)?)\s?°C/g
const SATT_RE = /(?:står|satt) på (\d+(?:[.,]\d+)?)\s?°C/
const ren = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
/** I appen heter det «appen», ikke Mitti (kortene er skrevet for papir + Mitti). */
const tilApp = (s) => ren(s).replace(/\bMitti\b/g, 'appen')

/* ---------- grenseverdier ---------- */
/** Én grense i teksten → regel for vurderTemp. Kritisk-nivåene følger «Ved avvik» på kortet. */
function regel(g) {
  const krav = `${g.op} ${g.tekstTall} °C`
  if (g.op === '≤') return { max: g.v, krav, ...(g.v <= -10 ? { critMax: g.v + 3 } : g.v <= 5 ? { critMax: 7 } : {}) }
  if (g.op === '<') return { max: g.v, strict: true, krav }
  if (g.op === '≥') return { min: g.v, krav, ...(g.v >= 55 ? { critMin: 48 } : {}) }
  return { min: g.v, strict: true, krav }
}

/** Alle grenser i en tekst, med etiketten som står foran (f.eks. «kjøl», «isdisk/frys»). */
export function grenserI(t) {
  const ut = []
  for (const m of String(t).matchAll(GRENSE_RE)) {
    const etikett = ren(t.slice(0, m.index).split(/[–,;·:(]/).pop())
    ut.push({ op: m[1], v: tall(m[2]), tekstTall: ren(m[2]).replace(/^-/, '−'), etikett })
  }
  return ut
}

/** Mønster fra fila. «(?i)» foran = uavhengig av store/små bokstaver (JavaScript kjenner ikke den skrivemåten). */
function monster(m) {
  const s = String(m ?? '')
  try { return s.startsWith('(?i)') ? new RegExp(s.slice(4), 'i') : new RegExp(s) } catch (e) { return null /* ugyldig mønster hoppes over */ }
}

function feltFraRegler(t, regler) {
  for (const r of regler || []) {
    if (monster(r.monster)?.test(t)) return [...r.felt]
  }
  return null
}

/**
 * Hvilken grense gjelder for felt nr. idx?
 * 1) feltnavnet står som etikett foran en grense («kjøl ≤ +4 °C») → den grensen
 * 2) feltet «målt»: det som måles ifølge teksten («mål kjølen selv») → den grensen
 * 3) like mange felt som grenser → samme rekkefølge, ellers første/siste grense
 */
function regelFor(navn, idx, felt, grenser, satt, t) {
  if (satt != null && /skap/i.test(navn) && felt.length > 1 && grenser.length === 1) {
    // varmeskapet er bare «satt på 75 °C» – varmholdingsgrensen gjelder for det som leses av
    return { min: 60, critMin: 48, krav: `satt på ${satt} °C · minst 60 °C` }
  }
  if (!grenser.length) return { krav: 'notér' }
  const grunn = navn.toLowerCase().replace(/\s*\d+$/, '')
  const medEtikett = (ord) => (ord.length < 3 ? null : grenser.find((g) => g.etikett && (g.etikett.toLowerCase().includes(ord) || ord.startsWith(g.etikett.toLowerCase()))))
  let treff = medEtikett(grunn)
  if (!treff && grunn === 'målt') treff = medEtikett(((t || '').match(/\bmål (\S+)/i) || [])[1]?.toLowerCase() || '')
  if (treff) return regel(treff)
  if (grenser.length === felt.length) return regel(grenser[idx])
  return regel(grenser[Math.min(idx, grenser.length - 1)])
}

/**
 * Ett sjekkpunkt fra kortet → punkter i appen.
 * Kortet har «OK» og «Temp / merknad» per linje: her blir det OK/Avvik + ett tallfelt per måleverdi.
 * Rene målinger («Mål …», «Les av …» uten «sjekk») får bare tallfelt.
 */
export function sjekkTilItems(c, regler, { utenFelt = false } = {}) {
  const erObj = c && typeof c === 'object'
  const t = ren(erObj ? c.t : c)
  const grenser = grenserI(erObj && c.grense != null ? [].concat(c.grense).join(' , ') : t)
  const satt = (t.match(SATT_RE) || [])[1] ?? null
  let felt = utenFelt ? [] : (erObj && Array.isArray(c.felt) ? c.felt.map(String) : feltFraRegler(t, regler))
  if (!felt) {
    const maaler = /\b(mål|les av)\b/i.test(t)
    // «Spør hvem som måler …» er et spørsmål til AL, ikke en måling kontrolløren gjør
    felt = !grenser.length || /hvem som måler/i.test(t) ? []
      : grenser.length === 1 ? [maaler ? 'målt' : 'verdi']
      : grenser.map((g, n) => (g.etikett && g.etikett.length <= 24 ? g.etikett : `verdi ${n + 1}`))
  }
  const foto = /ta bilde/i.test(t)
  const temps = felt.map((navn, idx) => ({
    t: 'temp', valgfri: true, l: navn, lang: felt.length === 1 && /^(målt|verdi)$/.test(navn) ? t : `${t} · ${navn}`,
    ...regelFor(navn, idx, felt, grenser, satt, t),
  }))
  const renMaaling = temps.length && /(^|:\s)(mål|les av)\b/i.test(t) && !/sjekk|spør|noter/i.test(t)
  if (renMaaling) return temps.map((x, n) => (n ? { ...x, under: true } : { ...x, hode: t }))
  return [{ t: 'yn', ok: true, valgfri: true, l: t, ...(foto ? { foto: true } : {}) }, ...temps.map((x) => ({ ...x, under: true }))]
}

export const sjekkTekst = (c) => ren(c && typeof c === 'object' ? c.t : c)

/* ---------- import ---------- */
/** Leser rundekort_*.json. Kaster feil hvis fila ikke ser ut som et rundekort. */
export function importerRundekortFil(j) {
  if (!j || !Array.isArray(j.skift) || !j.skift.length) throw new Error('Fant ingen «skift» i fila. Er det en rundekort-fil?')
  const event = ren(j.event)
  const nr = (event.match(/(\d{4})(?!.*\d{4})/) || [])[1] || ''
  const skift = j.skift.map((s, n) => ({
    nr: s.nr ?? n + 1, dag: ren(s.dag), dato: s.dato, horerTil: s.hoerer_til || null, natt: !!s.natt, merke: ren(s.merke),
    fra: s.fra, til: s.til, fokus: ren(s.fokus), start: ren(s.start), maler: s.maler || [],
    husk: (s.husk || []).map(tilApp), lesLogg: (s.les_logg || []).map(tilApp),
    rute: (s.rute || []).map((r) => ({ kl: ren(r.kl), sted: ren(r.sted), hva: ren(r.hva), mal: ren(r.mal), sjekk: r.sjekk || [] })),
  })).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s.dato) && s.fra && s.til)
    .sort((a, b) => (a.dato + a.fra).localeCompare(b.dato + b.fra))
  if (!skift.length) throw new Error('Ingen skift med dato og tid i fila.')
  return {
    nr, navn: event || 'Stevne', skift,
    kort: {
      stand: ren(j.stand), grenser: (j.grenser || []).map(tilApp), vedAvvik: (j.ved_avvik || []).map(tilApp),
      hverStasjon: (j.hver_stasjon || []).map(tilApp), feltRegler: j.felt_regler || [],
      // ekstra linje under «Ved avvik» bare på kort med ovn, grill eller fylling av varmeskap
      vedAvvikCcp: j.ved_avvik_ccp?.tekst ? { naar: String(j.ved_avvik_ccp.naar || ''), etter: +j.ved_avvik_ccp.etter || 0, tekst: tilApp(j.ved_avvik_ccp.tekst) } : null,
    },
  }
}

/** «Ved avvik» for ett skift: fellesteksten, pluss CCP-linjen når et sjekkpunkt eller «Les logg» på kortet passer. */
export function vedAvvikFor(s, kort) {
  const linjer = [...(kort?.vedAvvik || [])]
  const ccp = kort?.vedAvvikCcp
  const re = ccp && monster(ccp.naar)
  if (!re || !ccp.naar) return linjer
  const tekster = [...(s.rute || []).flatMap((r) => (r.sjekk || []).map(sjekkTekst)), ...(s.lesLogg || [])]
  if (tekster.some((x) => re.test(x))) linjer.splice(Math.min(ccp.etter + 1, linjer.length), 0, ccp.tekst)
  return linjer
}

/* ---------- skift → runde ---------- */
export const skiftNokkel = (s) => `${s.dato} ${s.fra}`

/** Stasjonene i en skiftrunde: ruten på kortet, og «Les logg» til slutt. */
export function skiftSteder(s, kort) {
  const KRIT = { t: 'crit', valgfri: true, l: 'KRITISK avvik på stasjonen? (se «Ved avvik»)' }
  const steder = s.rute.map((r) => ({
    navn: r.sted, kl: r.kl, hva: r.hva, mal: r.mal, tider: '', vindu: '', notes: [],
    items: [
      { t: 'yn', ok: true, valgfri: true, l: '«På hver stasjon» er sjekket: friske medarbeidere, hygiene og dagens IK-mat-liste' },
      ...r.sjekk.flatMap((c) => sjekkTilItems(c, kort?.feltRegler)),
      { t: 'photo', l: 'Bilde av stasjonen' },
      KRIT,
    ],
  }))
  if (s.lesLogg?.length) steder.push({
    navn: 'Les logg', kl: '', hva: 'Les loggene og sjekk at verdiene er ført', logg: true, tider: '', vindu: '', notes: [],
    items: s.lesLogg.map((l) => ({ t: 'yn', ok: true, valgfri: true, foto: true, l })),
  })
  return steder
}

/** Det som følger runden (øyeblikksbilde av kortet). */
export function skiftHode(s, kort) {
  return {
    nr: s.nr, dag: s.dag, dato: s.dato, horerTil: s.horerTil, natt: s.natt, merke: s.merke, fra: s.fra, til: s.til,
    fokus: s.fokus, start: s.start, husk: s.husk, lesLogg: s.lesLogg,
    vedAvvik: vedAvvikFor(s, kort), hverStasjon: kort?.hverStasjon || [], grenser: kort?.grenser || [], stand: kort?.stand || '',
  }
}

/* ---------- tid ---------- */
export function skiftTid(s) {
  const start = new Date(`${s.dato}T${s.fra}`)
  let slutt = new Date(`${s.dato}T${s.til}`)
  if (slutt <= start) slutt = new Date(slutt.getTime() + 864e5)
  return { start, slutt }
}
/** 'nå' (fra 15 min før til slutt), 'kommer' eller 'over'. */
export function skiftNaa(s, nå = new Date()) {
  const { start, slutt } = skiftTid(s)
  if (nå >= start.getTime() - 15 * 6e4 && nå < slutt) return 'nå'
  return nå < start ? 'kommer' : 'over'
}
/** Skift som vises under en dag: skiftets egen dato, og nattskift også under kvelden de hører til. */
export const skiftForDag = (skift, dato) => (skift || []).filter((s) => s.dato === dato || s.horerTil === dato)
  .sort((a, b) => (a.dato + a.fra).localeCompare(b.dato + b.fra))
