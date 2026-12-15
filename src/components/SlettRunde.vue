<script setup>
import { ref, computed } from 'vue'
import { BccButton } from '@bcc-code/component-library-vue'
import { S, app, go, melding, slettRunde, kanSletteRunde } from '../data/store.js'
import { dbHarSletting } from '../data/sky.js'

/* Slett en runde eller et skift, med spørsmål først. Brukes i pågående runde og i rapporten. */
const props = defineProps({ r: { type: Object, required: true } })
const bekreft = ref(false)
const venter = ref(false)
const ord = computed(() => (props.r.skift ? 'skiftet' : 'runden'))
const ferdige = computed(() => props.r.steder.filter((s) => s.ferdig).length)
const avvik = computed(() => S.avvik.filter((a) => a.runde === props.r.id).length)

async function slett() {
  const { r } = props
  const tilbake = { tab: r.last ? 'rapporter' : 'runde' }
  if (app.modus === 'sky' && app.online) {
    venter.value = true
    const klar = await dbHarSletting()
    venter.value = false
    if (klar === false) { melding('Databasen er ikke klar for sletting ennå: 0003_slett_runde.sql må kjøres i Supabase først.'); return }
  }
  slettRunde(r)
  melding(r.skift ? 'Skiftet er slettet' : 'Runden er slettet')
  go(tilbake)
}
</script>

<template>
  <span v-if="!kanSletteRunde(r)" class="liten muted">Låste runder kan bare slettes av IK-mat-ansvarlig.</span>
  <div v-else-if="bekreft" class="bekreft flex flex-col gap-2">
    <b>Slette {{ ord }}?</b>
    <span class="liten">{{ ferdige }} av {{ r.steder.length }} steder er kontrollert<template v-if="avvik">, med {{ avvik }} avvik</template>. Svar, bilder og avvik forsvinner fra appen for alle.</span>
    <span v-if="r.last" class="liten"><b>Rapporten er dokumentasjon ved tilsyn.</b> Slett den bare hvis den er en test eller en feil.</span>
    <div class="flex gap-2">
      <BccButton :label="`Slett ${ord}`" severity="danger" :loading="venter" @click="slett" />
      <BccButton label="Avbryt" severity="secondary" @click="bekreft = false" />
    </div>
  </div>
  <div v-else><BccButton :label="`Slett ${ord}`" size="small" severity="secondary" text @click="bekreft = true" /></div>
</template>
