<script setup>
/* Bildene for ett punkt: miniatyrer med × og knapp for neste bilde. Brukes av Sporsmaal og KravRad. */
import { computed } from 'vue'
import { app } from '../data/store.js'
import { komprimer, alleBilder, bildePatch, MAKS_BILDER } from '../lib/bilde.js'
import FotoBilde from './FotoBilde.vue'

const props = defineProps({ svar: { type: Object, default: () => ({}) }, ro: Boolean, kan: Boolean, tekst: { type: String, default: 'Ta bilde' }, pakrevd: Boolean })
const emit = defineEmits(['svar', 'foto'])
const bilder = computed(() => alleBilder(props.svar))
// flere bilder krever databasen med 0006; uten den blir det som før: ett bilde
const kanFlere = computed(() => app.modus !== 'sky' || app.flereBilder === true)
const visKnapp = computed(() => !props.ro && props.kan && (bilder.value.length === 0 || (kanFlere.value && bilder.value.length < MAKS_BILDER)))

async function velg(e) {
  const ledig = bilder.value.length ? (kanFlere.value ? MAKS_BILDER - bilder.value.length : 0) : 1
  for (const f of [...e.target.files].slice(0, Math.max(ledig, 0))) {
    const d = await komprimer(f)
    if (d) emit('foto', d)
  }
  e.target.value = ''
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
  <span v-if="visKnapp" class="filknapp chip" :class="{ pakrevd: pakrevd && !bilder.length }" style="color: var(--a-fg)">
    📷 {{ bilder.length ? 'Ta et bilde til' : tekst }}<input type="file" accept="image/*" capture="environment" multiple aria-label="Ta bilde" @change="velg" />
  </span>
</template>
