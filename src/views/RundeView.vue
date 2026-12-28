<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { BccButton, BccInput } from '@bcc-code/component-library-vue'
import { S, app, go, melding, valgtStevne, startRunde, lagUtkast, lasRunde, forlatRunde, fortsettRunde } from '../data/store.js'
import { MALER, GRUPPE_REKKEFOLGE, rundeNavn, erEnkel } from '../lib/katalog.js'
import { dagsliste } from '../lib/dagsliste.js'
import { huskFor } from '../lib/plan.js'
import { skiftForDag, skiftNokkel, skiftNaa } from '../lib/rundekort.js'
import { today, fmtDate, sorterSteder, aapenNaa } from '../lib/tid.js'
import { statusFor } from '../lib/vurdering.js'
import { dagStatus } from '../lib/dagstatus.js'
import { VISNINGER, visning } from '../lib/skiftvis.js'
import HuskBoks from '../components/HuskBoks.vue'
import SkiftInfo from '../components/SkiftInfo.vue'
import SlettRunde from '../components/SlettRunde.vue'
import SkiftSteg from './skift/SkiftSteg.vue'
import SkiftTidslinje from './skift/SkiftTidslinje.vue'
import SkiftKort from './skift/SkiftKort.vue'
import SkiftHurtig from './skift/SkiftHurtig.vue'

/* ---------- visning av kontrollskiftet (testfase: fem ulike måter å jobbe på) ---------- */
const VISNING_KOMP = { steg: SkiftSteg, tidslinje: SkiftTidslinje, kort: SkiftKort, hurtig: SkiftHurtig }
const valgtVis = computed(() => VISNINGER.find((v) => v.id === visning.value) || VISNINGER[0])

/* ---------- aktiv runde (flere steder eller kontrollskift; én kontroll fra «Dagens steder» åpnes direkte i stedet) ---------- */
const aktiv = computed(() => S.runder.find((r) => r.id === S.aktiv && !r.last && !erEnkel(r)))
onMounted(() => { app.utkast = null; if (S.runder.some((r) => r.id === S.aktiv && erEnkel(r))) forlatRunde() })
const ferdige = computed(() => (aktiv.value ? aktiv.value.steder.filter((x) => x.ferdig).length : 0))
const bekreftLas = ref(false)
function las() {
  const r = aktiv.value
  lasRunde(r); bekreftLas.value = false; melding('Runden er låst og lagret')
  go({ tab: 'rapporter', view: 'rapport', r: r.id, back: { tab: 'rapporter' }, tittel: 'Rapport · ' + fmtDate(r.dato) })
}
function apneSted(rs) {
  go({ tab: 'runde', view: 'stasjon', r: aktiv.value.id, rs: rs.id, back: { tab: 'runde' }, tittel: rs.def.navn })
}
function tilOversikt() { forlatRunde(); window.scrollTo(0, 0); melding('Runden står åpen – fortsett når du vil') }
// påbegynte runder (fra alle enheter): vises øverst i oversikten med «Fortsett» – unntatt kontroller som står i dagens liste
const paabegynte = computed(() => S.runder.filter((r) => !r.last && !liste.value.brukt.has(r.id)).sort((a, b) => b.dato.localeCompare(a.dato) || (b.opprettet || '').localeCompare(a.opprettet || '')))
const antallFerdig = (r) => r.steder.filter((x) => x.ferdig).length
const undertekst = (rs) => (rs.tid ? 'kontrollert kl. ' + rs.tid : rs.def.tider || rs.def.hva || rs.def.items.length + ' punkter')

/* ---------- ny runde ---------- */
const st = computed(() => valgtStevne())
const tpl = ref('kiosk')
const dato = ref(null)
watch(st, (s) => {
  if (!s) return
  const t = today()
  if (!s.dager.some((d) => d.dato === dato.value)) dato.value = (s.dager.find((d) => d.dato === t) || s.dager.find((d) => d.dato > t) || s.dager[0])?.dato
}, { immediate: true })
const dag = computed(() => st.value?.dager.find((d) => d.dato === dato.value))
const rundeDato = computed(() => (dag.value ? dato.value : today()))
function stederI(g) {
  if (dag.value) return sorterSteder(dag.value.steder.filter((s) => s.gruppe === g && s.aktiv)).map((s) => ({ ...s, fraPlan: true }))
  return MALER[g].stasjoner.map((s) => ({ id: s.id, gruppe: g, navn: s.navn, tider: '', vindu: '', notes: [], kort: [], mal: { tpl: g, id: s.id } }))
}
const kandidater = computed(() => stederI(tpl.value))
// hva som allerede er kontrollert denne dagen, per område
const status = computed(() => Object.fromEntries(GRUPPE_REKKEFOLGE.map((g) => [g, dagStatus(S.runder, { tpl: g, dato: rundeDato.value, stevne: st.value, steder: stederI(g) })])))
const gjort = computed(() => status.value[tpl.value].gjort)
const valgt = ref(new Set())
// Forvalg: stedene som ikke er kontrollert ennå. Settes på nytt bare når dag, område, steder eller det som er kontrollert endrer seg – ikke ved hver synkronisering.
watch(() => [rundeDato.value, tpl.value, ...kandidater.value.map((s) => s.id + (gjort.value.has(s.id) ? '+' : ''))].join('|'), () => {
  valgt.value = new Set(kandidater.value.filter((s) => !gjort.value.has(s.id)).map((s) => s.id))
}, { immediate: true })
const husk = computed(() => (dag.value ? huskFor(dag.value) : []))
const navn = ref(S.navn || app.bruker?.user_metadata?.navn || '')

/* ---------- dagens steder: ett sted om gangen ---------- */
const naaTid = ref(new Date())
const liste = computed(() => dagsliste({ runder: S.runder, stevne: st.value, dato: rundeDato.value, naa: naaTid.value }))
const navnFelt = ref(null)
const GRUPPENAVN = { kiosk: 'Kiosksalg', utlevering: 'Utlevering', kjokken: 'Sentralkjøkken' }
function apneKontroll(r) {
  if (S.runder.some((x) => x.id === r.id)) S.aktiv = r.id
  go({ tab: 'runde', view: 'stasjon', r: r.id, rs: r.steder[0].id, back: { tab: 'runde' }, tittel: r.steder[0].def.navn })
}
function kontroller(x) {
  if (x.paagaar) { apneKontroll(x.paagaar); return }
  if (!navn.value.trim()) { melding('Skriv inn navnet ditt først'); navnFelt.value?.querySelector('input')?.focus(); return }
  S.navn = navn.value.trim() // navnet huskes også om man går tilbake uten å svare
  // åpner bare sjekklisten; kontrollen starter når man svarer på noe
  apneKontroll(lagUtkast({ tpl: x.sted.gruppe, dato: rundeDato.value, stevne: st.value, steder: [x.sted], kontrollor: navn.value.trim() }))
}
function visRapport(x) {
  const r = S.runder.find((y) => y.id === x.gjort.runde)
  if (!r) return
  if (!r.last) { apneKontroll(r); return }
  go({ tab: 'runde', view: 'rapport', r: r.id, back: { tab: 'runde' }, tittel: 'Rapport · ' + fmtDate(r.dato) })
}
function undertekstSted(x) {
  const g = GRUPPENAVN[x.sted.gruppe]
  if (x.gjort) return `${g} · kl. ${x.gjort.tid} · ${x.gjort.av}`
  if (x.n === 'senere') return `${g} · kontroll fra ${x.fra}`
  return x.sted.tider ? `${g} · åpent ${x.sted.tider}` : g
}

function veksle(id) { const v = new Set(valgt.value); v.has(id) ? v.delete(id) : v.add(id); valgt.value = v }
function alleIngen() { valgt.value = valgt.value.size ? new Set() : new Set(kandidater.value.map((s) => s.id)) }
function start() {
  if (!navn.value.trim()) { melding('Skriv inn navnet ditt først'); return }
  const r = startRunde({ tpl: tpl.value, dato: rundeDato.value, stevne: st.value, steder: kandidater.value.filter((s) => valgt.value.has(s.id)), kontrollor: navn.value.trim() })
  if (erEnkel(r)) apneKontroll(r)
}

/* ---------- kontrollskift (rundekort) ---------- */
const harSkift = computed(() => !!st.value?.skift?.length)
const skiftDag = computed(() => skiftForDag(st.value?.skift, dato.value))
const naa = ref(new Date())
let klokke = null
onMounted(() => { klokke = setInterval(() => { naa.value = new Date(); naaTid.value = new Date() }, 30000) })
onUnmounted(() => clearInterval(klokke))
function skiftStatus(s) {
  const rr = S.runder.filter((r) => r.tpl === 'skift' && r.stevneId === st.value.id && r.skift && skiftNokkel(r.skift) === skiftNokkel(s))
  const p = rr.find((r) => !r.last)
  if (p) return { c: 'warn', t: 'Pågår · ' + p.kontrollor }
  if (rr.some((r) => r.last)) return { c: 'ok', t: 'Ferdig' }
  const n = skiftNaa(s, naa.value)
  return n === 'nå' ? { c: 'ok', t: 'Nå' } : n === 'over' ? { c: 'todo', t: 'Ikke gjort' } : null
}
function apneSkift(s) {
  go({ tab: 'runde', view: 'skift', st: st.value.id, sk: skiftNokkel(s), back: { tab: 'runde' }, tittel: `Skift ${s.fra}–${s.til}` })
}
</script>

<template>
  <!-- AKTIV RUNDE -->
  <template v-if="aktiv">
    <section class="flex flex-col gap-2">
      <div class="flex items-center gap-2">
        <span class="overtekst flex-1">{{ rundeNavn(aktiv) }} · {{ fmtDate(aktiv.dato) }} · {{ aktiv.kontrollor }}</span>
        <span class="liten mono">{{ ferdige }}/{{ aktiv.steder.length }}</span>
      </div>
      <div class="fremdrift"><i :style="{ width: (aktiv.steder.length ? (ferdige / aktiv.steder.length) * 100 : 0) + '%' }" /></div>
      <span class="liten muted">{{ aktiv.event }}</span>
      <button class="chip self-start" @click="tilOversikt">‹ Til oversikten</button>
    </section>
    <template v-if="aktiv.skift">
      <section class="visvelger flex flex-col gap-2">
        <span class="overtekst">Test · velg visning</span>
        <div class="chips">
          <button v-for="(v, n) in VISNINGER" :key="v.id" class="chip" :aria-pressed="valgtVis.id === v.id" @click="visning = v.id">{{ n + 1 }} · {{ v.navn }}</button>
        </div>
        <span class="liten muted">{{ valgtVis.om }}. Svarene er de samme i alle visninger – du kan bytte når som helst.</span>
      </section>
      <template v-if="valgtVis.id !== 'steg'">
        <section class="kort flex flex-col gap-1 liten">
          <div><span class="muted">Start: </span><b>{{ aktiv.skift.start }}</b></div>
          <div v-if="aktiv.skift.fokus" class="muted">{{ aktiv.skift.fokus }}</div>
        </section>
        <HuskBoks :husk="aktiv.skift.husk || []" />
      </template>
    </template>
    <component :is="VISNING_KOMP[valgtVis.id]" v-if="aktiv.skift && VISNING_KOMP[valgtVis.id]" :key="aktiv.id + valgtVis.id" :r="aktiv" />
    <div v-else class="liste">
      <button v-for="rs in aktiv.steder" :key="rs.id" class="rad" @click="apneSted(rs)">
        <span v-if="aktiv.skift" class="mono" style="min-width: 42px">{{ rs.def.kl }}</span>
        <span class="flex-1 min-w-0">
          <b class="block font-semibold">{{ rs.def.navn }}</b>
          <span :class="rs.def.hva && !rs.tid ? 'liten muted' : 'mono'">{{ undertekst(rs) }}</span>
          <span v-if="!rs.ferdig && rs.def.vindu" class="liten muted"> · kontroll {{ rs.def.vindu }}</span>
        </span>
        <template v-if="!rs.ferdig && rs.def.tider">
          <span v-if="aapenNaa(rs.def.tider, aktiv.dato) === true" class="pille ok">Åpen nå</span>
          <span v-else-if="aapenNaa(rs.def.tider, aktiv.dato) === false" class="pille todo">Stengt nå</span>
        </template>
        <span class="pille" :class="statusFor(rs).c">{{ statusFor(rs).t }}</span>
      </button>
    </div>
    <SkiftInfo v-if="aktiv.skift" :k="aktiv.skift" :vis="valgtVis.id === 'liste' ? ['vedAvvik', 'grenser'] : ['hverStasjon', 'vedAvvik', 'grenser']" />
    <div v-if="bekreftLas" class="bekreft flex flex-col gap-2">
      <b>Låse runden?</b>
      <span class="liten">{{ ferdige }} av {{ aktiv.steder.length }} steder er kontrollert. Etterpå kan ingen svar endres.</span>
      <div class="flex gap-2"><BccButton label="Lås runden" @click="las" /><BccButton label="Avbryt" severity="secondary" @click="bekreftLas = false" /></div>
    </div>
    <BccButton v-else :label="aktiv.skift ? 'Avslutt og lås skiftet' : 'Avslutt og lås runden'" severity="secondary" fluid @click="bekreftLas = true" />
    <span class="liten muted">Etter avslutning kan svarene ikke endres. Steder som ikke er kontrollert, står som «Ikke kontrollert» i rapporten.</span>
    <SlettRunde :key="'slett' + aktiv.id" :r="aktiv" />
  </template>

  <!-- NY RUNDE -->
  <template v-else>
    <section v-if="paabegynte.length" class="flex flex-col gap-2">
      <span class="overtekst">Påbegynt ({{ paabegynte.length }})</span>
      <div class="liste">
        <div v-for="r in paabegynte" :key="r.id" class="rad" style="cursor: default">
          <span class="flex-1 min-w-0">
            <b class="block font-semibold truncate">{{ r.skift ? `Kontrollskift ${r.skift.fra}–${r.skift.til}` : rundeNavn(r) }}</b>
            <span class="liten muted">{{ fmtDate(r.dato) }} · {{ r.kontrollor }} · {{ antallFerdig(r) }} av {{ r.steder.length }} kontrollert</span>
          </span>
          <BccButton label="Fortsett" size="small" @click="erEnkel(r) ? apneKontroll(r) : fortsettRunde(r)" />
        </div>
      </div>
    </section>
    <section v-if="st" class="flex flex-col gap-2">
      <span class="overtekst">{{ st.navn }}</span>
      <div class="chips">
        <button v-for="d in st.dager" :key="d.dato" class="chip" :aria-pressed="d.dato === dato" @click="dato = d.dato">
          {{ d.ukedag.slice(0, 3) }} {{ fmtDate(d.dato).slice(0, 5) }}{{ d.dato === today() ? ' · i dag' : '' }}
        </button>
      </div>
    </section>
    <div v-else class="husk">Ingen plan for stevnet ennå – alle steder i katalogen vises. Legg inn dagsplanen under «Plan».</div>

    <!-- DAGENS STEDER: ett sted om gangen, hvert sted én gang per dag -->
    <section ref="navnFelt" class="kort flex flex-col gap-2">
      <label class="felt">Kontrollør <BccInput v-model="navn" placeholder="Fornavn Etternavn" autocomplete="name" /></label>
      <span class="liten muted">{{ liste.ferdig.length }} av {{ liste.totalt }} steder kontrollert {{ liste.iDag ? 'i dag' : 'denne dagen' }}. Trykk på et sted for å kontrollere det.</span>
    </section>
    <HuskBoks :husk="husk" />
    <template v-for="seksjon in (liste.iDag
      ? [{ id: 'naa', navn: 'Nå – foreslått', rader: liste.naa }, { id: 'senere', navn: 'Senere i dag', rader: liste.senere }, { id: 'stengt', navn: 'Stengt nå – ikke kontrollert', rader: liste.stengt }]
      : [{ id: 'igjen', navn: 'Ikke kontrollert', rader: liste.igjen }])" :key="seksjon.id">
      <section v-if="seksjon.rader.length" class="flex flex-col gap-2">
        <div class="flex items-center"><span class="overtekst flex-1">{{ seksjon.navn }}</span><span class="liten muted mono">{{ seksjon.rader.length }}</span></div>
        <div class="liste">
          <button v-for="x in seksjon.rader" :key="x.sted.id" class="rad" @click="kontroller(x)">
            <span class="flex-1 min-w-0">
              <b class="block font-semibold">{{ x.sted.navn }}</b>
              <span class="liten muted">{{ undertekstSted(x) }}</span>
            </span>
            <span v-if="x.paagaar" class="pille warn">Pågår · {{ x.paagaar.kontrollor }}</span>
            <span v-else-if="x.n === 'senere'" class="pille todo">{{ x.fra }}</span>
            <span v-else-if="x.n === 'stengt'" class="pille todo">Stengt</span>
            <span v-else class="muted" aria-hidden="true">›</span>
          </button>
        </div>
      </section>
    </template>
    <section v-if="liste.ferdig.length" class="flex flex-col gap-2">
      <div class="flex items-center"><span class="overtekst flex-1">Ferdig {{ liste.iDag ? 'i dag' : 'denne dagen' }}</span><span class="liten muted mono">{{ liste.ferdig.length }}</span></div>
      <div class="liste">
        <div v-for="x in liste.ferdig" :key="x.sted.id" class="rad" style="cursor: default">
          <button class="flex-1 min-w-0 text-left" :aria-label="`Rapport for ${x.sted.navn}`" @click="visRapport(x)">
            <b class="block font-semibold">{{ x.sted.navn }}</b>
            <span class="liten muted">{{ undertekstSted(x) }}<template v-if="x.gjort.antall > 1"> · {{ x.gjort.antall }} ganger</template></span>
          </button>
          <span v-if="x.paagaar" class="pille warn">Pågår · {{ x.paagaar.kontrollor }}</span>
          <span v-else class="pille" :class="x.gjort.status.c">{{ x.gjort.status.t }}</span>
          <button class="chip" :aria-label="`Kontroller ${x.sted.navn} igjen`" @click="kontroller(x)">Igjen</button>
        </div>
      </div>
    </section>
    <div v-if="!liste.totalt" class="kort liten muted">Ingen steder er åpne denne dagen. Endre under «Plan».</div>

    <details class="kort">
      <summary class="liten font-semibold">Flere steder i én runde{{ harSkift ? ' eller kontrollskift' : '' }}</summary>
      <div class="flex flex-col gap-4 pt-3">
    <!-- kontrollskift fra rundekortet -->
    <section v-if="harSkift" class="flex flex-col gap-2">
      <span class="overtekst">Kontrollskift ({{ skiftDag.length }})</span>
      <div v-if="skiftDag.length" class="liste">
        <button v-for="s in skiftDag" :key="skiftNokkel(s)" class="rad" :aria-label="`Kontrollskift ${s.fra}–${s.til}`" @click="apneSkift(s)">
          <span class="mono" style="min-width: 84px; font-size: 14px"><b>{{ s.fra }}–{{ s.til }}</b></span>
          <span class="flex-1 min-w-0">
            <b class="block font-semibold truncate">{{ s.start }}</b>
            <span class="liten muted">{{ s.rute.length }} stasjoner<template v-if="s.merke"> · {{ s.merke }}</template><template v-if="s.dato !== dato"> · natt til {{ fmtDate(s.dato).slice(0, 5) }}</template></span>
          </span>
          <span v-if="skiftStatus(s)" class="pille" :class="skiftStatus(s).c">{{ skiftStatus(s).t }}</span>
        </button>
      </div>
      <div v-else class="kort liten muted">Ingen kontrollskift denne dagen.</div>
      <span class="liten muted">Velg skiftet ditt for å se rundekortet: start, rute, sjekkpunkter og grenser.</span>
    </section>

    <div class="flex flex-col gap-4">
      <span v-if="harSkift" class="overtekst">Runde med flere steder</span>
      <div class="flex flex-col gap-4">
        <section class="grid gap-2" role="group" aria-label="Velg kontroll">
          <button v-for="g in GRUPPE_REKKEFOLGE" :key="g" class="kort text-left flex flex-col" :style="g === tpl ? 'border-color: var(--a-brand); box-shadow: inset 0 0 0 1px var(--a-brand)' : ''" :aria-pressed="g === tpl" @click="tpl = g">
            <span class="flex items-center gap-2">
              <b class="flex-1" style="font-family: Archivo, sans-serif">{{ MALER[g].navn }}</b>
              <span v-if="status[g].paagaar.length" class="pille warn">Pågår · {{ status[g].paagaar.join(', ') }}</span>
              <span v-if="status[g].ferdig" class="pille ok">✓ Ferdig</span>
              <span v-else-if="status[g].gjort.size" class="pille todo">{{ status[g].gjort.size }} av {{ status[g].totalt }}</span>
            </span>
            <span class="liten muted">{{ status[g].totalt }} {{ st ? 'åpne steder denne dagen' : 'steder' }}</span>
            <span v-if="status[g].siste" class="liten" style="color: var(--a-ok)">✓ {{ status[g].gjort.size }} kontrollert · sist kl. {{ status[g].siste.tid }} av {{ status[g].siste.av }}</span>
          </button>
        </section>
        <section class="flex flex-col gap-2">
          <div class="flex items-center"><span class="overtekst flex-1">Ta med i runden ({{ valgt.size }} av {{ kandidater.length }})</span>
            <button v-if="kandidater.length" class="chip" @click="alleIngen">Alle / ingen</button></div>
          <div v-if="kandidater.length" class="chips">
            <button v-for="s in kandidater" :key="s.id" class="chip" :class="{ gjort: gjort.has(s.id) }" :aria-pressed="valgt.has(s.id)" @click="veksle(s.id)">
              {{ s.navn }}<small v-if="s.tider">{{ s.tider }}</small>
              <small v-if="gjort.has(s.id)" class="gjort-tid">✓ kl. {{ gjort.get(s.id).tid }}{{ gjort.get(s.id).antall > 1 ? ` (${gjort.get(s.id).antall} ganger)` : '' }}<template v-if="gjort.get(s.id).status.c !== 'ok'"> · {{ gjort.get(s.id).status.t }}</template></small>
            </button>
          </div>
          <span v-if="gjort.size" class="liten muted">Steder med ✓ er kontrollert denne dagen og er ikke valgt. Trykk på et sted for å kontrollere det en gang til.</span>
          <div v-if="!kandidater.length" class="kort liten muted">Ingen {{ MALER[tpl].navn.toLowerCase() }}-steder er åpne denne dagen. Endre under «Plan».</div>
        </section>

        <BccButton label="Start runde" :disabled="!valgt.size" fluid @click="start" />
      </div>
    </div>
      </div>
    </details>
  </template>
</template>
