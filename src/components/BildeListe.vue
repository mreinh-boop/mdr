<script setup>
/* Bildene for ett punkt: miniatyrer med × og knapp for flere bilder. Brukes av Sporsmaal og KravRad.
   Knappen åpner kameraet i appen (flere bilder etter hverandre); uten det telefonens kamera som før. */
import { computed, ref } from 'vue'
import { app } from '../data/store.js'
import { komprimer, alleBilder, bildePatch, harKamera, MAKS_BILDER } from '../lib/bilde.js'
import FotoBilde from './FotoBilde.vue'
import KameraVindu from './KameraVindu.vue'

const props = defineProps({ svar: { type: Object, default: () => ({}) }, ro: Boolean, kan: Boolean, tekst: { type: String, default: 'Ta bilde' }, pakrevd: Boolean, tittel: { type: String, default: '' } })
const emit = defineEmits(['svar', 'foto'])
const bilder = computed(() => alleBilder(props.svar))
// flere bilder krever databasen med 0006; uten den blir det som før: ett bilde
const kanFlere = computed(() => app.modus !== 'sky' || app.flereBilder === true)
const ledig = computed(() => Math.max(0, (kanFlere.value ? MAKS_BILDER : 1) - bilder.value.length))
const visKnapp = computed(() => !props.ro && props.kan && ledig.value > 0)
const iAppen = harKamera()
const kamera = ref(false)

async function velg(e) {
  const filer = [...e.target.files].slice(0, ledig.value)
  e.target.value = ''
  for (const f of filer) {
    const d = await komprimer(f)
    if (d) emit('foto', d)
  }
}
function fjern(k) {
  if (!confirm('Fjerne bildet?')) return
  emit('svar', bildePatch(bilder.value.filter((_, n) => n !== k)))
}
</script>

<template>
  <span v-for="(b, k) in bilder" :key="(b.fotoPath || b.photo).slice(-60)" class="bilde-boks">
    <FotoBilde :kilde="b.photo" />
    <button v-if="!ro" type="button" class="bilde-fjern" aria-label="Fjern bildet" @click="fjern(k)">×</button>
  </span>
  <template v-if="visKnapp">
    <button v-if="iAppen" type="button" class="filknapp chip" :class="{ pakrevd: pakrevd && !bilder.length }" style="color: var(--a-fg)" @click="kamera = true">
      📷 {{ bilder.length ? 'Flere bilder' : tekst }}
    </button>
    <span v-else class="filknapp chip" :class="{ pakrevd: pakrevd && !bilder.length }" style="color: var(--a-fg)">
      📷 {{ bilder.length ? 'Flere bilder' : tekst }}<input type="file" accept="image/*" capture="environment" multiple aria-label="Ta bilde" @change="velg" />
    </span>
  </template>
  <KameraVindu v-if="kamera" :igjen="ledig" :tittel="tittel" @foto="(d) => emit('foto', d)" @lukk="kamera = false" />
</template>
