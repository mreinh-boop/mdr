<script setup>
/* Visning 3 – Tidslinje: hele skiftet på én side etter klokka, stasjonene åpnes der de står. */
import { ref, computed, nextTick } from 'vue'
import { BccButton } from '@bcc-code/component-library-vue'
import { melding, settSvar, settFoto } from '../../data/store.js'
import { statusFor, ubesvart } from '../../lib/vurdering.js'
import { today, nowTime } from '../../lib/tid.js'
import { nesteAapne, lagreStasjon } from '../../lib/skiftvis.js'
import Sporsmaal from '../../components/Sporsmaal.vue'

const props = defineProps({ r: Object })
const apen = ref(props.r.steder[nesteAapne(props.r)]?.id || null)
const mangel = ref([])
// «Nå»: stasjonen som etter klokka står for tur (bare på selve dagen)
const naa = computed(() => {
  if (props.r.dato !== today()) return -1
  const t = nowTime().slice(0, 5)
  let n = -1
  props.r.steder.forEach((x, k) => { if (x.def.kl && x.def.kl <= t) n = k })
  return n
})
const fylt = (rs) => rs.def.items.length - ubesvart(rs.def.items, rs.svar) - rs.def.items.filter((it) => it.t === 'photo' || it.t === 'crit').length
const antall = (rs) => rs.def.items.filter((it) => it.t !== 'photo' && it.t !== 'crit').length

function veksle(rs) { mangel.value = []; apen.value = apen.value === rs.id ? null : rs.id }
async function lagre(rs, n) {
  const res = lagreStasjon(props.r, rs)
  mangel.value = res.mangler || []
  if (res.mangler) { await nextTick(); document.querySelector('[data-mangler="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }
  melding(res.avvik ? `Lagret · ${res.avvik} avvik registrert` : 'Lagret · alt OK')
  const neste = props.r.steder[nesteAapne(props.r, n)]
  apen.value = neste?.id || null
  await nextTick()
  if (neste) document.getElementById('tl-' + neste.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
</script>

<template>
  <div class="tl">
    <div v-for="(rs, n) in r.steder" :id="'tl-' + rs.id" :key="rs.id" class="tl-rad" :class="[statusFor(rs).c, { ferdig: rs.ferdig, apen: apen === rs.id }]">
      <div class="tl-tid">
        <span class="mono">{{ rs.def.kl || 'logg' }}</span>
        <i class="tl-prikk">{{ rs.ferdig ? '✓' : '' }}</i>
        <span v-if="n === naa && !rs.ferdig" class="pille ok">Nå</span>
      </div>
      <div class="tl-kort">
        <button class="tl-hode" :aria-expanded="apen === rs.id" @click="veksle(rs)">
          <span class="flex-1 min-w-0">
            <b class="block">{{ rs.def.navn }}</b>
            <span class="liten muted">{{ rs.ferdig ? 'kontrollert kl. ' + rs.tid : rs.def.hva }}</span>
          </span>
          <span v-if="rs.ferdig" class="pille" :class="statusFor(rs).c">{{ statusFor(rs).t }}</span>
          <span v-else class="liten mono muted">{{ fylt(rs) }}/{{ antall(rs) }}</span>
        </button>
        <template v-if="apen === rs.id">
          <div class="tl-punkter">
            <Sporsmaal v-for="(it, i) in rs.def.items" :key="i" :it="it" :i="i" :svar="rs.svar[i] || {}" :mangler="mangel.includes(i)"
              @svar="(p) => settSvar(r, rs, i, p)" @foto="(d) => settFoto(r, rs, i, d)" />
          </div>
          <div class="tl-fot flex flex-col gap-2">
            <span v-if="mangel.length" class="krav">{{ mangel.length }} punkt mangler notat eller bilde – merket med «Mangler».</span>
            <BccButton :label="rs.ferdig ? 'Lagre endringer' : 'Ferdig her – neste stasjon'" fluid @click="lagre(rs, n)" />
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
