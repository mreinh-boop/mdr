<script setup>
import { ref, computed } from 'vue'
import { BccButton } from '@bcc-code/component-library-vue'
import { S, app, go, melding, hentTilbake, ansvarlig } from '../data/store.js'
import { fmtDate, fmtTid } from '../lib/tid.js'

/* Øverst i rapporten for en arkivert runde: hvem slettet, når og hvorfor, og knapp for å hente den tilbake. */
const props = defineProps({ r: { type: Object, required: true } })
const bekreft = ref(false)
const navn = ref(S.navn || '')
const kan = computed(() => ansvarlig())
const ord = computed(() => (props.r.skift ? 'skiftet' : 'runden'))

function hent() {
  const { r } = props
  if (!hentTilbake(r, navn.value.trim())) { melding('Bare IK-mat-ansvarlig kan hente runder tilbake'); bekreft.value = false; return }
  melding(r.skift ? 'Skiftet er hentet tilbake' : 'Runden er hentet tilbake')
  go(r.last ? { tab: 'rapporter', view: 'rapport', r: r.id, back: { tab: 'rapporter' }, tittel: 'Rapport · ' + fmtDate(r.dato) } : { tab: 'rapporter' })
}
</script>

<template>
  <section class="arkivert flex flex-col gap-3">
    <div class="flex flex-col gap-1">
      <b>Ligger i arkivet</b>
      <span class="liten">Slettet {{ fmtTid(r.slettet.tid) }}<template v-if="r.slettet.navn"> av {{ r.slettet.navn }}</template></span>
      <span v-if="r.slettet.grunn" class="liten">Grunn: {{ r.slettet.grunn }}</span>
    </div>
    <template v-if="bekreft && kan">
      <label class="felt">Hvem henter {{ ord }} tilbake?<input v-model="navn" autocomplete="name" maxlength="80" placeholder="Navn" /></label>
      <div class="flex gap-2">
        <BccButton label="Hent tilbake" :disabled="!navn.trim()" @click="hent" />
        <BccButton label="Avbryt" severity="secondary" @click="bekreft = false" />
      </div>
    </template>
    <div v-else-if="kan"><BccButton label="Hent tilbake" severity="secondary" @click="bekreft = true" /></div>
    <span v-else class="liten muted">Bare IK-mat-ansvarlig kan hente den tilbake.</span>
  </section>
</template>
