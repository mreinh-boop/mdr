<script setup>
/* Ett tallfelt (temperatur) med grense og fargedom. Brukes i de alternative skiftvisningene. */
import { computed } from 'vue'
import { vurderTemp } from '../lib/vurdering.js'
import { rensTall } from '../lib/skiftvis.js'

const props = defineProps({ it: Object, svar: { type: Object, default: () => ({}) }, ro: Boolean, stor: Boolean, liten: Boolean })
const emit = defineEmits(['svar'])
const dom = computed(() => vurderTemp(props.it, props.svar.v))
// iPhone-talltastaturet har ikke minustegn: egen ±-knapp på frysefelt
const minus = computed(() => props.it.max != null && props.it.max < 0)
function snu() {
  const v = String(props.svar.v ?? '')
  emit('svar', { v: v.startsWith('-') ? v.slice(1) : '-' + v })
}
</script>

<template>
  <div class="tall" :class="[dom, { stor, liten }]">
    <span class="tall-navn">{{ it.l }}</span>
    <span class="tall-boks">
      <button v-if="minus && !ro" type="button" class="tall-pm" aria-label="Bytt fortegn" @click="snu">±</button>
      <input type="text" inputmode="decimal" :value="svar.v === 'ia' ? '' : svar.v ?? ''" :disabled="ro" :aria-label="it.lang || it.l" :placeholder="svar.v === 'ia' ? 'i.a.' : '–'"
        @input="emit('svar', { v: rensTall($event.target.value) })" />
      <i>{{ it.unit || '°C' }}</i>
    </span>
    <span class="tall-krav">{{ dom === 'crit' ? 'KRITISK · ' : dom === 'warn' ? 'Avvik · ' : '' }}{{ it.krav }}</span>
  </div>
</template>
