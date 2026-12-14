<script setup>
/* Kompakt notat + bilde for ett punkt (brukes i tabell- og hurtigvisningen). */
import { computed } from 'vue'
import { kravFor } from '../lib/vurdering.js'
import { komprimer } from '../lib/bilde.js'
import FotoBilde from './FotoBilde.vue'

const props = defineProps({ it: Object, svar: { type: Object, default: () => ({}) }, ro: Boolean, alltidFoto: Boolean, fototekst: { type: String, default: 'Ta bilde' } })
const emit = defineEmits(['svar', 'foto'])
const krav = computed(() => kravFor(props.it, props.svar))
const visNotat = computed(() => krav.value.note || props.svar.note)
const visFoto = computed(() => props.alltidFoto || krav.value.photo || props.svar.photo)
async function velg(e) {
  const f = e.target.files[0]; if (!f) return
  const d = await komprimer(f)
  if (d) emit('foto', d)
  e.target.value = ''
}
</script>

<template>
  <div v-if="visNotat || visFoto" class="kravrad">
    <input v-if="visNotat" class="inp" :value="svar.note || ''" :disabled="ro" :placeholder="krav.note ? 'Notat påkrevd: hva er galt, og hva er gjort?' : 'Notat'" aria-label="Notat"
      @input="emit('svar', { note: $event.target.value })" />
    <div v-if="visFoto" class="foto flex items-center gap-2 flex-wrap">
      <FotoBilde v-if="svar.photo" :kilde="svar.photo" />
      <button v-if="svar.photo && !ro" class="chip" @click="emit('svar', { photo: undefined })">Fjern</button>
      <span v-if="!svar.photo && !ro" class="filknapp chip" :class="{ pakrevd: krav.photo }">📷 {{ krav.photo && it.t !== 'photo' ? 'Bilde påkrevd' : fototekst }}<input type="file" accept="image/*" capture="environment" aria-label="Ta bilde" @change="velg" /></span>
    </div>
  </div>
</template>
