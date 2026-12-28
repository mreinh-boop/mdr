<script setup>
import { ref, computed } from 'vue'
import { BccButton } from '@bcc-code/component-library-vue'
import { S, app, go, melding, slettRunde, kanSletteRunde } from '../data/store.js'
import { dbHarArkiv } from '../data/sky.js'
import { erEnkel } from '../lib/katalog.js'

/* Slett en runde eller et skift: den flyttes til arkivet, med hvem og hvorfor. Brukes i pågående runde og i rapporten.
   Pågående runder kan alle slette; låste bare IK-mat-ansvarlig. */
const props = defineProps({ r: { type: Object, required: true } })
const GRUNNER = ['Testrunde', 'Startet ved en feil', 'Registrert to ganger']
const bekreft = ref(false)
const venter = ref(false)
const navn = ref(S.navn || '')
const grunn = ref('')
const ord = computed(() => (props.r.skift ? 'skiftet' : erEnkel(props.r) ? 'kontrollen' : 'runden'))
const ferdige = computed(() => props.r.steder.filter((s) => s.ferdig).length)
const avvik = computed(() => S.avvik.filter((a) => a.runde === props.r.id).length)
const kan = computed(() => kanSletteRunde(props.r))
const mangler = computed(() => !navn.value.trim() || !grunn.value.trim())

async function slett() {
  const { r } = props
  const tilbake = { tab: r.last ? 'rapporter' : 'runde' }
  if (app.modus === 'sky' && app.online) {
    venter.value = true
    const klar = await dbHarArkiv()
    venter.value = false
    if (klar === false) { melding('Databasen er ikke klar for arkivet ennå: 0005_arkiv.sql må kjøres i Supabase først.'); return }
  }
  if (!slettRunde(r, { navn: navn.value.trim(), grunn: grunn.value.trim() })) { melding('Bare IK-mat-ansvarlig kan slette låste runder'); bekreft.value = false; return }
  melding(`${ord.value.charAt(0).toUpperCase() + ord.value.slice(1)} ligger i arkivet`)
  go(tilbake)
}
</script>

<template>
  <div v-if="bekreft && kan" class="bekreft flex flex-col gap-3">
    <div class="flex flex-col gap-1">
      <b>Slette {{ ord }}?</b>
      <span class="liten"><template v-if="r.steder.length > 1">{{ ferdige }} av {{ r.steder.length }} steder er kontrollert<template v-if="avvik">, med {{ avvik }} avvik</template>. </template>Alt flyttes til arkivet under «Rapporter», og IK-mat-ansvarlig kan hente det tilbake.</span>
    </div>
    <label class="felt">Hvem sletter?<input v-model="navn" autocomplete="name" maxlength="80" placeholder="Navn" /></label>
    <div class="flex flex-col gap-2">
      <label class="felt">Hvorfor?<input v-model="grunn" maxlength="200" placeholder="Skriv eller velg" /></label>
      <div class="chips"><button v-for="g in GRUNNER" :key="g" type="button" class="chip" :aria-pressed="grunn === g" @click="grunn = g">{{ g }}</button></div>
    </div>
    <div class="flex gap-2">
      <BccButton :label="`Slett ${ord}`" severity="danger" :loading="venter" :disabled="mangler" @click="slett" />
      <BccButton label="Avbryt" severity="secondary" @click="bekreft = false" />
    </div>
  </div>
  <div v-else-if="kan"><BccButton :label="`Slett ${ord}`" severity="secondary" @click="bekreft = true" /></div>
  <p v-else class="liten muted">Låste runder kan bare slettes av IK-mat-ansvarlig.</p>
</template>
