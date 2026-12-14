<script setup>
import { ref, computed } from 'vue'
import { BccButton, BccInput } from '@bcc-code/component-library-vue'
import { S, app, go, melding, finnStevne, startSkift } from '../data/store.js'
import { skiftNokkel, sjekkTekst, skiftHode } from '../lib/rundekort.js'
import { fmtDate } from '../lib/tid.js'
import HuskBoks from '../components/HuskBoks.vue'
import SkiftInfo from '../components/SkiftInfo.vue'

/* Rundekortet for ett kontrollskift: les gjennom, skriv navn, start. */
const st = computed(() => finnStevne(app.route.st))
const s = computed(() => st.value?.skift?.find((x) => skiftNokkel(x) === app.route.sk))
const runder = computed(() => S.runder.filter((r) => r.tpl === 'skift' && r.stevneId === st.value?.id && r.skift && skiftNokkel(r.skift) === app.route.sk))
const paagaar = computed(() => runder.value.find((r) => !r.last))
const ferdige = computed(() => runder.value.filter((r) => r.last))
const navn = ref(S.navn || app.bruker?.user_metadata?.navn || '')

function start() {
  if (!navn.value.trim()) { melding('Skriv inn navnet ditt først'); return }
  startSkift({ stevne: st.value, skift: s.value, kontrollor: navn.value.trim() })
  go({ tab: 'runde' })
}
function fortsett() { S.aktiv = paagaar.value.id; go({ tab: 'runde' }) }
function rapport(r) { go({ tab: 'rapporter', view: 'rapport', r: r.id, back: app.route, tittel: 'Rapport · ' + fmtDate(r.dato) }) }
</script>

<template>
  <template v-if="s">
    <section class="kort flex flex-col gap-2">
      <span class="overtekst">{{ s.dag }}<template v-if="s.merke"> · {{ s.merke }}</template></span>
      <h2 class="tittel">Kontrollskift kl. {{ s.fra }}–{{ s.til }}</h2>
      <div class="liten"><span class="muted">Start: </span><b>{{ s.start }}</b></div>
      <div v-if="s.fokus" class="liten muted">{{ s.fokus }}</div>
    </section>

    <div v-for="r in ferdige" :key="r.id" class="kort liten flex items-center gap-2">
      <span class="pille ok">Ferdig</span>
      <span class="flex-1">Kontrollert av {{ r.kontrollor }}<template v-if="r.lastTid">, låst kl. {{ r.lastTid }}</template></span>
      <button class="chip" @click="rapport(r)">Se rapport</button>
    </div>

    <HuskBoks :husk="s.husk" />

    <section class="flex flex-col gap-2">
      <span class="overtekst">Rute ({{ s.rute.length }} stasjoner)</span>
      <div class="liste">
        <div v-for="(r, n) in s.rute" :key="n" class="rad" style="align-items: flex-start; cursor: default">
          <span class="mono" style="min-width: 42px; padding-top: 2px">{{ r.kl }}</span>
          <span class="flex-1 min-w-0">
            <b class="block font-semibold">{{ r.sted }}</b>
            <span v-if="r.hva" class="liten muted block">{{ r.hva }}</span>
            <ul class="liten mt-1 pl-4 list-disc flex flex-col gap-1"><li v-for="(c, i) in r.sjekk" :key="i">{{ sjekkTekst(c) }}</li></ul>
          </span>
        </div>
      </div>
    </section>

    <section v-if="s.lesLogg?.length" class="kort liten flex flex-col gap-1">
      <b>Les logg</b>
      <ul class="pl-5 list-disc flex flex-col gap-1"><li v-for="l in s.lesLogg" :key="l">{{ l }}</li></ul>
    </section>

    <SkiftInfo :k="skiftHode(s, st.rundekort)" />

    <section v-if="paagaar" class="kort flex flex-col gap-2">
      <span class="liten">Skiftet er startet av <b>{{ paagaar.kontrollor }}</b> ({{ paagaar.steder.filter((x) => x.ferdig).length }} av {{ paagaar.steder.length }} stasjoner kontrollert).</span>
      <BccButton label="Fortsett skiftet" fluid @click="fortsett" />
    </section>
    <template v-else>
      <section class="kort flex flex-col gap-2">
        <label class="felt">Kontrollør <BccInput v-model="navn" placeholder="Fornavn Etternavn" autocomplete="name" /></label>
      </section>
      <BccButton :label="ferdige.length ? 'Start skiftet på nytt' : 'Start skiftet'" :severity="ferdige.length ? 'secondary' : undefined" fluid @click="start" />
    </template>
    <span v-if="st.rundekort?.stand" class="liten muted">Rundekort, stand {{ st.rundekort.stand }}.</span>
  </template>
  <div v-else class="kort muted">Fant ikke skiftet. Rundekortene kan være importert på nytt – gå tilbake og velg skiftet igjen.</div>
</template>
