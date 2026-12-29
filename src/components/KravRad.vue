<script setup>
/* Kompakt notat + bilde for ett punkt (brukes i tabell- og hurtigvisningen). */
import { computed } from 'vue'
import { kravFor } from '../lib/vurdering.js'
import { alleBilder } from '../lib/bilde.js'
import BildeListe from './BildeListe.vue'

const props = defineProps({ it: Object, svar: { type: Object, default: () => ({}) }, ro: Boolean, alltidFoto: Boolean, fototekst: { type: String, default: 'Ta bilde' } })
const emit = defineEmits(['svar', 'foto'])
const krav = computed(() => kravFor(props.it, props.svar))
const visNotat = computed(() => krav.value.note || props.svar.note)
const visFoto = computed(() => props.alltidFoto || krav.value.photo || alleBilder(props.svar).length > 0)
</script>

<template>
  <div v-if="visNotat || visFoto" class="kravrad">
    <input v-if="visNotat" class="inp" :value="svar.note || ''" :disabled="ro" :placeholder="krav.note ? 'Notat påkrevd: hva er galt, og hva er gjort?' : 'Notat'" aria-label="Notat"
      @input="emit('svar', { note: $event.target.value })" />
    <div v-if="visFoto" class="foto flex items-center gap-2 flex-wrap">
      <BildeListe :svar="svar" :ro="ro" kan :tittel="it.hode || it.l" :pakrevd="krav.photo" :tekst="krav.photo && it.t !== 'photo' ? 'Bilde påkrevd' : fototekst" @svar="(p) => emit('svar', p)" @foto="(d) => emit('foto', d)" />
    </div>
  </div>
</template>
