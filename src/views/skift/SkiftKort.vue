<script setup>
/* Visning 4 – Rundekort: som papirkortet. Én tabell per stasjon, kryss av i ruten, tall i kolonnen. */
import { ref } from 'vue'
import { melding, settSvar, settFoto } from '../../data/store.js'
import { statusFor } from '../../lib/vurdering.js'
import { grupper, gruppeKlasse, lagreStasjon, nesteKryss } from '../../lib/skiftvis.js'
import TallFelt from '../../components/TallFelt.vue'
import KravRad from '../../components/KravRad.vue'

const props = defineProps({ r: Object })
const mangel = ref({}) // { stasjon-id: [idx] }
const KRYSS = { ja: '✓', nei: '✗', ia: '–' }
const svar = (rs, i) => rs.svar[i] || {}
const rader = (rs) => grupper(rs.def.items).filter((g) => g.type === 'yn' || g.type === 'temp')
const enkelt = (rs, t) => rs.def.items.findIndex((it) => it.t === t)
const erYn = (rs, g) => rs.def.items[g.i].t === 'yn'
const tall = (rs, g) => g.idx.filter((i) => rs.def.items[i].t === 'temp')

function kryss(rs, i) { settSvar(props.r, rs, i, { v: nesteKryss(svar(rs, i).v) }) }
function kritisk(rs, i) { settSvar(props.r, rs, i, { v: svar(rs, i).v === 'ja' ? 'nei' : 'ja' }) }
function lagre(rs) {
  const res = lagreStasjon(props.r, rs)
  mangel.value = { ...mangel.value, [rs.id]: res.mangler || [] }
  if (res.mangler) { melding('Notat eller bilde mangler – se rød markering'); return }
  melding(res.avvik ? `${rs.def.navn}: lagret · ${res.avvik} avvik` : `${rs.def.navn}: lagret · alt OK`)
}
const mgl = (rs, i) => (mangel.value[rs.id] || []).includes(i)
</script>

<template>
  <div class="liten muted">Trykk i ruten: ✓ i orden · ✗ avvik · – ikke aktuelt. Tall rett i kolonnen.</div>
  <section v-for="rs in r.steder" :key="rs.id" class="rk" :class="{ ferdig: rs.ferdig }">
    <header class="rk-hode">
      <span class="mono rk-kl">{{ rs.def.kl || 'Logg' }}</span>
      <span class="flex-1 min-w-0"><b class="block">{{ rs.def.navn }}</b><span class="liten">{{ rs.def.hva }}</span></span>
      <span v-if="rs.ferdig" class="pille" :class="statusFor(rs).c">{{ statusFor(rs).t }}</span>
    </header>
    <div class="rk-kol overtekst"><span>Sjekk</span><span>OK</span><span>Temp</span></div>
    <template v-for="g in rader(rs)" :key="g.i">
      <div class="rk-rad" :class="gruppeKlasse(rs, g)">
        <span class="rk-tekst">{{ g.tekst }}</span>
        <span class="rk-ok">
          <button v-if="erYn(rs, g)" class="rk-kryss" :class="svar(rs, g.i).v" :aria-label="'OK: ' + g.tekst" @click="kryss(rs, g.i)">{{ KRYSS[svar(rs, g.i).v] || '' }}</button>
        </span>
        <span class="rk-tall">
          <TallFelt v-for="i in tall(rs, g)" :key="i" liten :it="rs.def.items[i]" :svar="svar(rs, i)" @svar="(p) => settSvar(r, rs, i, p)" />
        </span>
      </div>
      <template v-for="i in g.idx" :key="'k' + i">
        <KravRad :it="rs.def.items[i]" :svar="svar(rs, i)" :alltid-foto="!!rs.def.items[i].foto" class="rk-krav" :class="{ mgl: mgl(rs, i) }"
          @svar="(p) => settSvar(r, rs, i, p)" @foto="(d) => settFoto(r, rs, i, d)" />
      </template>
    </template>
    <footer class="rk-fot">
      <KravRad v-if="enkelt(rs, 'photo') >= 0" :it="rs.def.items[enkelt(rs, 'photo')]" :svar="svar(rs, enkelt(rs, 'photo'))" alltid-foto fototekst="Bilde av stasjonen"
        :class="{ mgl: mgl(rs, enkelt(rs, 'photo')) }" @svar="(p) => settSvar(r, rs, enkelt(rs, 'photo'), p)" @foto="(d) => settFoto(r, rs, enkelt(rs, 'photo'), d)" />
      <template v-if="enkelt(rs, 'crit') >= 0">
        <label class="rk-krit" :class="{ paa: svar(rs, enkelt(rs, 'crit')).v === 'ja' }">
          <button class="rk-kryss" :class="svar(rs, enkelt(rs, 'crit')).v === 'ja' ? 'nei' : ''" aria-label="Kritisk avvik" @click="kritisk(rs, enkelt(rs, 'crit'))">{{ svar(rs, enkelt(rs, 'crit')).v === 'ja' ? '!' : '' }}</button>
          Kritisk avvik (ring skiftleder)
        </label>
        <KravRad :it="rs.def.items[enkelt(rs, 'crit')]" :svar="svar(rs, enkelt(rs, 'crit'))" :class="{ mgl: mgl(rs, enkelt(rs, 'crit')) }"
          @svar="(p) => settSvar(r, rs, enkelt(rs, 'crit'), p)" @foto="(d) => settFoto(r, rs, enkelt(rs, 'crit'), d)" />
      </template>
      <button class="rk-sign" @click="lagre(rs)">{{ rs.ferdig ? 'Lagre endringer · kontrollert kl. ' + rs.tid : 'Stasjonen er ferdig' }}</button>
    </footer>
  </section>
</template>
