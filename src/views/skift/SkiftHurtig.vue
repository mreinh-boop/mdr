<script setup>
/* Visning 5 – Hurtig: bare tall og avvik. Alt som ikke er merket, lagres som OK med én knapp. */
import { ref, computed } from 'vue'
import { melding, settSvar, settFoto } from '../../data/store.js'
import { grupper, gruppeKlasse, nesteAapne, lagreStasjon, settRestenOk } from '../../lib/skiftvis.js'
import TallFelt from '../../components/TallFelt.vue'
import KravRad from '../../components/KravRad.vue'

const props = defineProps({ r: Object })
const forste = nesteAapne(props.r)
const si = ref(forste < 0 ? 0 : forste)
const mangel = ref([])
const rs = computed(() => props.r.steder[si.value])
const rader = computed(() => grupper(rs.value.def.items).filter((g) => g.type === 'yn' || g.type === 'temp'))
const fotoI = computed(() => rs.value.def.items.findIndex((it) => it.t === 'photo'))
const kritI = computed(() => rs.value.def.items.findIndex((it) => it.t === 'crit'))
const svar = (i) => rs.value.svar[i] || {}
const erYn = (g) => rs.value.def.items[g.i].t === 'yn'
const tall = (g) => g.idx.filter((i) => rs.value.def.items[i].t === 'temp')
const MERKE = { nei: 'Avvik', ia: 'Ikke aktuelt' }

// trykk: i orden → avvik → ikke aktuelt → i orden
function merk(i) { settSvar(props.r, rs.value, i, { v: { nei: 'ia', ia: null }[svar(i).v] ?? 'nei' }) }
function kritisk() { settSvar(props.r, rs.value, kritI.value, { v: svar(kritI.value).v === 'ja' ? null : 'ja' }) }
function bytt(n) { si.value = n; mangel.value = []; window.scrollTo(0, 0) }
function lagre() {
  settRestenOk(props.r, rs.value)
  const res = lagreStasjon(props.r, rs.value)
  mangel.value = res.mangler || []
  if (res.mangler) { melding(res.mangler.includes(fotoI.value) ? 'Bilde av stasjonen mangler' : 'Notat eller bilde mangler ved avviket'); return }
  melding(res.avvik ? `Lagret · ${res.avvik} avvik registrert` : 'Lagret · alt OK')
  const n = nesteAapne(props.r, si.value)
  if (n >= 0) bytt(n)
}
</script>

<template>
  <div class="steg-rute">
    <button v-for="(x, n) in r.steder" :key="x.id" :class="{ her: n === si, ferdig: x.ferdig }" :aria-label="x.def.navn" @click="bytt(n)">{{ x.ferdig ? '✓' : x.def.kl || 'Logg' }}</button>
  </div>

  <section class="hu">
    <header class="hu-hode">
      <span class="mono">{{ rs.def.kl }}</span>
      <b>{{ rs.def.navn }}</b>
      <span class="liten">{{ rs.ferdig ? 'kontrollert kl. ' + rs.tid : rs.def.hva }}</span>
    </header>

    <div v-for="g in rader" :key="g.i" class="hu-rad" :class="gruppeKlasse(rs, g)">
      <div class="flex items-start gap-2">
        <span class="flex-1 hu-tekst">{{ g.tekst }}</span>
        <button v-if="erYn(g)" class="hu-merke" :class="svar(g.i).v" :aria-label="'Merk: ' + g.tekst" @click="merk(g.i)">{{ MERKE[svar(g.i).v] || '✓' }}</button>
      </div>
      <div v-if="tall(g).length" class="hu-tall">
        <TallFelt v-for="i in tall(g)" :key="i" :it="rs.def.items[i]" :svar="svar(i)" @svar="(p) => settSvar(r, rs, i, p)" />
      </div>
      <template v-for="i in g.idx" :key="'k' + i">
        <KravRad :it="rs.def.items[i]" :svar="svar(i)" :class="{ mgl: mangel.includes(i) }" @svar="(p) => settSvar(r, rs, i, p)" @foto="(d) => settFoto(r, rs, i, d)" />
      </template>
    </div>

    <div v-if="kritI >= 0" class="hu-rad" :class="{ critq: svar(kritI).v === 'ja' }">
      <div class="flex items-center gap-2">
        <span class="flex-1 hu-tekst">Kritisk avvik på stasjonen? Ring skiftleder med en gang.</span>
        <button class="hu-merke" :class="svar(kritI).v === 'ja' ? 'nei' : ''" aria-label="Kritisk avvik" @click="kritisk">{{ svar(kritI).v === 'ja' ? 'KRITISK' : 'Nei' }}</button>
      </div>
      <KravRad :it="rs.def.items[kritI]" :svar="svar(kritI)" :class="{ mgl: mangel.includes(kritI) }" @svar="(p) => settSvar(r, rs, kritI, p)" @foto="(d) => settFoto(r, rs, kritI, d)" />
    </div>

    <footer class="hu-fot">
      <KravRad v-if="fotoI >= 0" :it="rs.def.items[fotoI]" :svar="svar(fotoI)" alltid-foto fototekst="Bilde av stasjonen" :class="{ mgl: mangel.includes(fotoI) }"
        @svar="(p) => settSvar(r, rs, fotoI, p)" @foto="(d) => settFoto(r, rs, fotoI, d)" />
      <button class="hu-ok" @click="lagre">{{ rs.ferdig ? 'Lagre endringer' : 'Alt annet OK – lagre' }}</button>
      <span class="liten muted">Skriv tallene, og trykk på ✓ bare der noe ikke er i orden. Resten lagres som OK.</span>
    </footer>
  </section>
</template>
