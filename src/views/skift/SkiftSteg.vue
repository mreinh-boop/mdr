<script setup>
/* Visning 2 – Steg for steg: ett punkt om gangen, store knapper, går videre av seg selv. */
import { ref, computed, watch } from 'vue'
import { BccButton } from '@bcc-code/component-library-vue'
import { S, melding, settSvar, settFoto } from '../../data/store.js'
import { grupper, manglerI, nesteAapne, lagreStasjon } from '../../lib/skiftvis.js'
import TallFelt from '../../components/TallFelt.vue'
import KravRad from '../../components/KravRad.vue'
import HuskBoks from '../../components/HuskBoks.vue'

const props = defineProps({ r: Object })
// tilbake i runden: samme stasjon og punkt som sist, så lenge stasjonen ikke er lagret i mellomtiden
const sist = S.plass?.[props.r.id]
const fortsett = sist && props.r.steder[sist.si] && !props.r.steder[sist.si].ferdig
const forste = fortsett ? sist.si : nesteAapne(props.r)
const si = ref(forste < 0 ? 0 : forste)
const pi = ref(fortsett ? sist.pi : -1) // -1 = «gå til stasjonen», gr.length = ferdig
const visMangler = ref(false)
const rs = computed(() => props.r.steder[si.value])
const gr = computed(() => grupper(rs.value.def.items))
const g = computed(() => gr.value[pi.value])
const alleFerdig = computed(() => props.r.steder.every((x) => x.ferdig))
const ferdigSkjerm = ref(forste < 0)
const svar = (i) => rs.value.svar[i] || {}
const harSvar = computed(() => g.value?.idx.some((i) => svar(i).v || svar(i).photo))
const sisteSteg = computed(() => pi.value === gr.value.length - 1)
if (pi.value >= gr.value.length) pi.value = -1
watch([si, pi], ([s, p]) => { if (!S.plass) S.plass = {}; S.plass[props.r.id] = { si: s, pi: p } }, { immediate: true })

const KNAPPER = { yn: [['ja', 'OK', 'ja'], ['nei', 'Avvik', 'nei'], ['ia', 'Ikke aktuelt', 'ia']], crit: [['nei', 'Nei', 'ja'], ['ja', 'Ja – kritisk', 'nei']] }

function velg(i, it, v) {
  const samme = svar(i).v === v
  settSvar(props.r, rs.value, i, { v: samme ? null : v })
  // ett enkelt punkt som er i orden: rett videre
  const iOrden = it.t === 'crit' ? v === 'nei' : v !== 'nei'
  if (!samme && iOrden && g.value.idx.length === 1 && !it.foto) setTimeout(neste, 220)
}
function neste() {
  if (pi.value < 0) { pi.value = 0; return topp() }
  if (manglerI(rs.value, g.value).length) { visMangler.value = true; return }
  visMangler.value = false
  if (!sisteSteg.value) { pi.value++; return topp() }
  const res = lagreStasjon(props.r, rs.value)
  if (res.mangler) {
    pi.value = gr.value.findIndex((x) => x.idx.some((i) => res.mangler.includes(i)))
    visMangler.value = true; melding('Noe påkrevd mangler på stasjonen'); return
  }
  melding(res.avvik ? `Lagret · ${res.avvik} avvik registrert` : 'Lagret · alt OK')
  const n = nesteAapne(props.r, si.value)
  if (n >= 0) { si.value = n; pi.value = -1 } else ferdigSkjerm.value = true
  topp()
}
function tilbake() { visMangler.value = false; if (pi.value >= 0) pi.value--; topp() }
function hopp(n) { si.value = n; pi.value = -1; ferdigSkjerm.value = false; visMangler.value = false; topp() }
const topp = () => window.scrollTo(0, 0)
</script>

<template>
  <!-- stasjonene som små knapper: hvor er jeg, hva er gjort -->
  <div class="steg-rute">
    <button v-for="(x, n) in r.steder" :key="x.id" :class="{ her: n === si && !ferdigSkjerm, ferdig: x.ferdig }" :aria-label="x.def.navn" @click="hopp(n)">
      {{ x.ferdig ? '✓' : x.def.kl || 'Logg' }}
    </button>
  </div>

  <section v-if="ferdigSkjerm && alleFerdig" class="steg-kort">
    <span class="steg-stor">✓</span>
    <b class="steg-tittel">Alle stasjoner er kontrollert</b>
    <span class="muted">Avslutt og lås skiftet nederst på siden. Trykk på en stasjon over for å se eller rette noe.</span>
  </section>

  <!-- gå til stasjonen -->
  <section v-else-if="pi < 0" class="steg-kort">
    <span class="overtekst">{{ rs.ferdig ? 'Kontrollert kl. ' + rs.tid : rs.def.logg ? 'Til slutt' : 'Neste stasjon' }} · {{ si + 1 }} av {{ r.steder.length }}</span>
    <span v-if="rs.def.kl" class="steg-stor mono">{{ rs.def.kl }}</span>
    <b class="steg-tittel">{{ rs.def.navn }}</b>
    <span class="muted">{{ rs.def.hva }}</span>
    <template v-if="si === 0">
      <div class="liten text-left w-full"><span class="muted">Start: </span><b>{{ r.skift.start }}</b></div>
      <HuskBoks :husk="r.skift.husk || []" class="text-left w-full" />
    </template>
    <ul v-if="!rs.def.logg && si === 0" class="steg-liste liten">
      <li v-for="h in r.skift.hverStasjon" :key="h">{{ h }}</li>
    </ul>
    <BccButton :label="rs.def.logg ? 'Start' : 'Jeg er her – start'" fluid @click="neste" />
  </section>

  <!-- ett punkt -->
  <section v-else-if="g" class="steg-kort">
    <span class="overtekst">{{ rs.def.kl }} {{ rs.def.navn }} · punkt {{ pi + 1 }} av {{ gr.length }}</span>
    <div class="fremdrift w-full"><i :style="{ width: ((pi + 1) / gr.length) * 100 + '%' }" /></div>
    <b class="steg-tekst">{{ g.tekst }}</b>

    <template v-for="i in g.idx" :key="i">
      <div v-if="KNAPPER[rs.def.items[i].t]" class="steg-knapper">
        <button v-for="[v, l, c] in KNAPPER[rs.def.items[i].t]" :key="v" :class="c" :aria-pressed="svar(i).v === v" @click="velg(i, rs.def.items[i], v)">{{ l }}</button>
      </div>
      <TallFelt v-else-if="rs.def.items[i].t === 'temp'" stor :it="rs.def.items[i]" :svar="svar(i)" @svar="(p) => settSvar(r, rs, i, p)" />
      <KravRad :it="rs.def.items[i]" :svar="svar(i)" :alltid-foto="rs.def.items[i].t === 'photo' || !!rs.def.items[i].foto"
        :fototekst="rs.def.items[i].t === 'photo' ? 'Ta bilde av stasjonen' : 'Ta bilde'" class="w-full"
        @svar="(p) => settSvar(r, rs, i, p)" @foto="(d) => settFoto(r, rs, i, d)" />
      <span v-if="rs.def.items[i].t === 'crit' && svar(i).v === 'ja'" class="krav">Ring skiftleder umiddelbart.</span>
    </template>

    <span v-if="visMangler" class="krav">{{ g.type === 'photo' ? 'Bilde av stasjonen er påkrevd.' : 'Notat (og bilde ved kritisk) er påkrevd før du går videre.' }}</span>
    <div class="flex gap-2 w-full">
      <BccButton label="‹" severity="secondary" aria-label="Forrige" @click="tilbake" />
      <BccButton class="flex-1" :label="sisteSteg ? 'Lagre stasjonen' : harSvar || g.type === 'photo' ? 'Neste' : 'Hopp over'" :severity="harSvar || sisteSteg || g.type === 'photo' ? undefined : 'secondary'" @click="neste" />
    </div>
  </section>
</template>
