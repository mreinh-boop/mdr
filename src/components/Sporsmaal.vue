<script setup>
import { computed, ref } from 'vue'
import { BccTextarea } from '@bcc-code/component-library-vue'
import { vurderTemp, verdictTekst, kravFor } from '../lib/vurdering.js'
import { alleBilder } from '../lib/bilde.js'
import BildeListe from './BildeListe.vue'

const props = defineProps({ it: Object, i: Number, svar: Object, ro: Boolean, mangler: Boolean })
const emit = defineEmits(['svar', 'foto'])

const valg = computed(() => props.it.t === 'crit'
  ? [['nei', 'Nei', 'ja'], ['ja', 'Ja', 'nei']]
  : props.it.ok
    ? [['ja', 'OK', 'ja'], ['nei', 'Avvik', 'nei'], ['ia', 'Ikke aktuelt', 'ia']]
    : [['ja', 'Ja', 'ja'], ['nei', 'Nei', 'nei'], ['ia', 'Ikke aktuelt', 'ia']])
const dom = computed(() => (props.it.t === 'temp' ? vurderTemp(props.it, props.svar.v) : null))
const krav = computed(() => kravFor(props.it, props.svar))
const klasse = computed(() => {
  if (props.it.t === 'yn' && props.svar.v === 'nei') return 'bad'
  if (props.it.t === 'crit' && props.svar.v === 'ja') return 'critq'
  if (dom.value === 'warn') return 'bad'
  if (dom.value === 'crit') return 'critq'
  return ''
})
// temperatur som ikke kan måles nå (kjøleskap ikke i bruk, ingen burgere i dag …)
const ia = computed(() => props.it.t === 'temp' && props.svar.v === 'ia')
/* Rundekort-punkter (valgfri) og «Ikke aktuelt»: notat kan legges til uten at det er krav. */
const aapneNotat = ref(false)
const visNotat = computed(() => krav.value.note || props.svar.note || aapneNotat.value)
const harBilde = computed(() => alleBilder(props.svar).length > 0)
const visFoto = computed(() => krav.value.photo || harBilde.value || props.it.t === 'photo' || props.it.foto || (props.it.ok && props.svar.v === 'nei'))
// bilde kan tas på alle punkter i sjekklisten (ikke på underfelt, de hører til punktet over)
const fotoMulig = computed(() => visFoto.value || (!props.ro && !props.it.under && (props.it.t === 'yn' || props.it.t === 'temp')))
const kanNotat = computed(() => ((props.it.valgfri && props.it.t !== 'temp') || ia.value) && !visNotat.value && !props.ro)
const iGruppe = computed(() => props.it.under || props.it.hode)
// iPhone-talltastaturet har ikke minustegn: egen ±-knapp på frysefelt
const minus = computed(() => props.it.t === 'temp' && props.it.max != null && props.it.max < 0)
function snu() {
  const v = String(props.svar.v ?? '')
  emit('svar', { v: v.startsWith('-') ? v.slice(1) : '-' + v })
}

function velg(v) {
  // valgfrie punkter kan nullstilles ved å trykke på samme svar igjen
  emit('svar', { v: props.it.valgfri && props.svar.v === v ? null : v })
}
</script>

<template>
  <div class="sp" :class="[klasse, { under: it.under }]" :data-mangler="mangler">
    <span v-if="it.hode" class="font-medium">{{ it.hode }}</span>
    <span v-else-if="!it.under" class="font-medium">{{ it.l }}<span v-if="it.t === 'temp' && it.krav" class="muted liten"> · krav {{ it.krav }}</span></span>

    <div v-if="it.t === 'yn' || it.t === 'crit'" class="seg" :style="{ gridTemplateColumns: `repeat(${valg.length},1fr)` }">
      <button v-for="[v, l, c] in valg" :key="v" :class="c" :aria-pressed="svar.v === v" :disabled="ro" @click="velg(v)">{{ l }}</button>
    </div>

    <div v-else-if="it.t === 'temp'" class="flex items-center gap-x-3 gap-y-1 flex-wrap">
      <span v-if="iGruppe" class="feltnavn">{{ it.l }}</span>
      <button v-if="minus && !ro" type="button" class="tall-pm" aria-label="Bytt fortegn" @click="snu">±</button>
      <input class="inp mono" style="max-width: 110px; font-size: 18px; text-align: right" type="text" inputmode="decimal" :value="ia ? '' : svar.v ?? ''" :disabled="ro" :aria-label="it.lang || it.l"
        @input="emit('svar', { v: $event.target.value.replace(',', '.').replace(/[^\d.\-−]/g, '').replace('−', '-') })" />
      <span class="mono muted">{{ it.unit || '°C' }}</span>
      <span v-if="iGruppe && it.krav && !dom && !ia" class="muted liten">{{ it.krav }}</span>
      <span class="dom" :class="dom">{{ verdictTekst(dom) }}<template v-if="iGruppe && dom && dom !== 'ok' && it.krav"> ({{ it.krav }})</template></span>
      <button v-if="!ro || ia" type="button" class="chip ia" :aria-pressed="ia" :disabled="ro" @click="emit('svar', { v: ia ? '' : 'ia' })">Ikke aktuelt</button>
    </div>

    <label v-if="visNotat" class="felt">
      <span>Notat <span v-if="krav.note" class="krav">påkrevd</span></span>
      <BccTextarea :model-value="svar.note || ''" :disabled="ro" rows="2" auto-resize placeholder="Hva er galt, og hva er gjort?" @update:model-value="(v) => emit('svar', { note: v })" />
    </label>

    <div v-if="fotoMulig || kanNotat" class="foto flex items-center gap-2 flex-wrap">
      <BildeListe :svar="svar" :ro="ro" :kan="fotoMulig" :tekst="visFoto ? 'Ta bilde' : 'Bilde'" :tittel="it.hode || it.l" @svar="(p) => emit('svar', p)" @foto="(d) => emit('foto', d)" />
      <button v-if="kanNotat" class="chip" @click="aapneNotat = true">+ Notat</button>
      <span v-if="krav.photo && !harBilde && it.t !== 'photo'" class="krav">bilde påkrevd</span>
    </div>

    <span v-if="it.t === 'crit' && svar.v === 'ja'" class="liten">Ring skiftleder umiddelbart.</span>
    <span v-if="mangler" class="krav">Mangler</span>
  </div>
</template>
