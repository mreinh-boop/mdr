<script setup>
import { ref, computed, watch } from 'vue'
import { app } from '../data/store.js'
import { hentLogg } from '../data/sky.js'
import { fmtTid } from '../lib/tid.js'

/* Hva som har skjedd med runden. Databasen fører historikken (0005); uten nett vises det enheten vet. */
const props = defineProps({ r: { type: Object, required: true } })
const fraDb = ref(null)
// hentes på nytt når køen er sendt, så den siste hendelsen kommer med
watch(() => [props.r.id, app.ko.length], async ([id, venter]) => { if (app.modus === 'sky' && !venter) fraDb.value = await hentLogg(id) }, { immediate: true })

const TEKST = { 'låst': 'Avsluttet og låst', 'slettet': 'Slettet', 'hentet tilbake': 'Hentet tilbake' }
const linjer = computed(() => {
  const { r } = props
  const logg = fraDb.value || r.logg || []
  const ut = logg.map((l) => ({ tid: fmtTid(l.tid), tekst: TEKST[l.hendelse] || l.hendelse, navn: l.navn, grunn: l.grunn }))
  // runder fra før historikken fantes
  if (r.last && !logg.some((l) => l.hendelse === 'låst')) ut.unshift({ tid: r.lastTid ? 'kl. ' + r.lastTid : '', tekst: TEKST['låst'], navn: r.kontrollor })
  if (r.slettet && !logg.some((l) => l.hendelse === 'slettet')) ut.push({ tid: fmtTid(r.slettet.tid), tekst: 'Slettet', navn: r.slettet.navn, grunn: r.slettet.grunn })
  if (r.opprettet) ut.unshift({ tid: fmtTid(r.opprettet), tekst: 'Startet', navn: r.kontrollor })
  return ut
})
</script>

<template>
  <section v-if="linjer.length" class="kort flex flex-col gap-2">
    <h2 class="tittel">Historikk</h2>
    <ol class="flex flex-col gap-2">
      <li v-for="(l, i) in linjer" :key="i" class="liten">
        <b>{{ l.tekst }}</b><template v-if="l.navn"> av {{ l.navn }}</template>
        <span v-if="l.grunn" class="block">Grunn: {{ l.grunn }}</span>
        <span class="block muted mono">{{ l.tid }}</span>
      </li>
    </ol>
  </section>
</template>
