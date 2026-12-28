<script setup>
import { ref, computed } from 'vue'
import { BccButton, BccMessage } from '@bcc-code/component-library-vue'
import { S, app, go, melding, settSvar, settFoto, fullforSted, lasRunde } from '../data/store.js'
import { erEnkel } from '../lib/katalog.js'
import { mangler, ubesvart } from '../lib/vurdering.js'
import Sporsmaal from '../components/Sporsmaal.vue'
import SkiftInfo from '../components/SkiftInfo.vue'
import SlettRunde from '../components/SlettRunde.vue'

const r = computed(() => S.runder.find((x) => x.id === app.route.r))
const rs = computed(() => r.value?.steder.find((x) => x.id === app.route.rs))
const ro = computed(() => r.value?.last)
// én kontroll fra «Dagens steder»: «Ferdig» lagrer og låser, og stedet er kontrollert for dagen
const enkel = computed(() => erEnkel(r.value))
const mangel = ref([])
const tomme = ref(0)
// «På hver stasjon» står åpent på første stasjon i skiftet, deretter lukket
const forste = computed(() => !r.value?.steder.some((x) => x.ferdig))

function lagre(likevel = false) {
  const m = mangler(rs.value.def.items, rs.value.svar)
  mangel.value = m
  if (m.length) {
    tomme.value = 0
    setTimeout(() => document.querySelector('[data-mangler="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
    return
  }
  // rundekort: punkter kan stå tomme, men vi spør én gang før lagring
  const t = r.value.skift ? ubesvart(rs.value.def.items, rs.value.svar) : 0
  if (t && !likevel) { tomme.value = t; return }
  tomme.value = 0
  const p = fullforSted(r.value, rs.value)
  if (enkel.value) {
    lasRunde(r.value)
    melding(`${rs.value.def.navn} ferdig · ${p.length ? p.length + ' avvik registrert' : 'alt OK'}`)
  } else melding(p.length ? `Lagret · ${p.length} avvik registrert` : 'Lagret · alt OK')
  go({ tab: 'runde' })
}
</script>

<template>
  <template v-if="rs">
    <section v-if="rs.def.kl || rs.def.hva" class="kort liten">
      <span v-if="rs.def.kl" class="mono">kl. {{ rs.def.kl }}</span><template v-if="rs.def.kl && rs.def.hva"> · </template>{{ rs.def.hva }}
    </section>
    <section v-if="rs.def.tider || rs.def.notes?.length" class="kort flex flex-col gap-1 liten">
      <div v-if="rs.def.tider"><span class="muted">Åpent</span> <span class="mono">{{ rs.def.tider }}</span>
        <template v-if="rs.def.vindu"> · <span class="muted">kontroll</span> <span class="mono">{{ rs.def.vindu }}</span></template></div>
      <div v-for="n in rs.def.notes" :key="n">{{ n }}</div>
    </section>
    <SkiftInfo v-if="r.skift && !rs.def.logg" :k="r.skift" :vis="['hverStasjon']" :apen="forste ? 'hverStasjon' : ''" />
    <div class="liste">
      <Sporsmaal v-for="(it, i) in rs.def.items" :key="i" :it="it" :i="i" :svar="rs.svar[i] || {}" :ro="ro" :mangler="mangel.includes(i)"
        @svar="(patch) => settSvar(r, rs, i, patch)" @foto="(d) => settFoto(r, rs, i, d)" />
    </div>
    <SkiftInfo v-if="r.skift" :k="r.skift" :vis="['vedAvvik', 'grenser']" />
    <template v-if="!ro">
      <BccMessage v-if="mangel.length" severity="error" :message="`${mangel.length} punkt mangler svar, notat eller bilde. De er merket med «Mangler».`" />
      <div v-if="tomme" class="husk flex flex-col gap-2">
        <span><b>{{ tomme }} {{ tomme === 1 ? 'punkt er' : 'punkter er' }} ikke fylt ut.</b> Lagre likevel?</span>
        <div class="flex gap-2"><BccButton label="Lagre likevel" size="small" @click="lagre(true)" /><BccButton label="Fyll ut" size="small" severity="secondary" @click="tomme = 0" /></div>
      </div>
      <BccButton v-else :label="enkel ? `Ferdig – ${rs.def.navn}` : `Lagre ${rs.def.navn}`" fluid @click="lagre()" />
      <span v-if="enkel" class="liten muted">Etter «Ferdig» er stedet kontrollert for i dag, og svarene kan ikke endres. Du kan gå tilbake og fortsette senere.</span>
      <SlettRunde v-if="enkel" :key="'slett' + r.id" :r="r" />
      <span v-else-if="rs.ferdig" class="liten muted">Stedet er allerede lagret kl. {{ rs.tid }}. Endringer oppdaterer avvikene til runden låses.</span>
    </template>
  </template>
  <div v-else class="kort muted">Fant ikke stedet.</div>
</template>
