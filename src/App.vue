<script setup>
import { computed, ref } from 'vue'
import { BccAppNavigation } from '@bcc-code/component-library-vue'
import { EventNoteIcon, FactCheckIcon, WarningIcon, DescriptionIcon } from '@bcc-code/icons-vue'
import { S, app, go, oppdaterFraSky, loggUt, provAvvistIgjen, forkastAvvist } from './data/store.js'
import { fmtDate } from './lib/tid.js'
import { visBruker } from './lib/bruker.js'
import LoginView from './views/LoginView.vue'
import PlanView from './views/PlanView.vue'
import RundeView from './views/RundeView.vue'
import StasjonView from './views/StasjonView.vue'
import SkiftView from './views/SkiftView.vue'
import AvvikView from './views/AvvikView.vue'
import RapporterView from './views/RapporterView.vue'
import RapportView from './views/RapportView.vue'
import ArkivView from './views/ArkivView.vue'

const apneAvvik = computed(() => S.avvik.filter((a) => a.status === 'åpen').length)
const faner = computed(() => [
  { key: 'plan', title: 'Plan', icon: EventNoteIcon },
  { key: 'runde', title: 'Runde', icon: FactCheckIcon },
  { key: 'avvik', title: apneAvvik.value ? `Avvik (${apneAvvik.value})` : 'Avvik', icon: WarningIcon },
  { key: 'rapporter', title: 'Rapporter', icon: DescriptionIcon },
])
const visning = computed(() => ({
  plan: PlanView, runde: RundeView, stasjon: StasjonView, skift: SkiftView, avvik: AvvikView, rapporter: RapporterView, rapport: RapportView, arkiv: ArkivView,
}[app.route.view || app.route.tab]))
const tittel = computed(() => app.route.tittel || { plan: 'Plan', runde: 'Runde', avvik: 'Avvik', rapporter: 'Rapporter' }[app.route.tab] || 'IK-mat Kontroll')
const trengerLogin = computed(() => app.modus === 'sky' && !app.bruker)

// Endringer som databasen har avvist: vises til de er sendt på nytt eller forkastet.
const visAvvist = ref(false)
const sender = ref(false)
async function provIgjen() { sender.value = true; try { await provAvvistIgjen() } finally { sender.value = false } }
function forkast() {
  if (!confirm('Forkaste endringene som ikke ble lagret? De slettes fra denne enheten, og appen viser det som står i databasen.')) return
  visAvvist.value = false; forkastAvvist()
}
</script>

<template>
  <div v-if="!app.klar" class="wrap py-10 muted">Laster …</div>
  <LoginView v-else-if="trengerLogin" />
  <template v-else>
    <header class="sticky top-0 z-20 text-white" style="background: var(--a-brand); padding-top: env(safe-area-inset-top)">
      <div class="wrap flex items-center gap-3 py-3">
        <button v-if="app.route.back" class="text-2xl leading-none px-1" aria-label="Tilbake" @click="go(app.route.back)">‹</button>
        <h1 class="flex-1 min-w-0 truncate font-bold text-lg" style="font-family: Archivo, sans-serif">{{ tittel }}</h1>
        <button v-if="app.modus === 'sky'" class="liten opacity-90" @click="oppdaterFraSky" :title="'Sist synkronisert ' + (app.sistSynk || '–')">
          <span v-if="!app.online">Frakoblet</span>
          <span v-else-if="app.synker">Sender …</span>
          <span v-else-if="app.ko.length">{{ app.ko.length }} venter</span>
          <span v-else-if="app.avvist.length">{{ app.avvist.length }} ikke lagret</span>
          <span v-else>Synkronisert</span>
        </button>
      </div>
    </header>
    <div v-if="app.modus === 'lokal'" class="liten" style="background: var(--color-default-yellow-100)">
      <div class="wrap py-1.5">Lokal testmodus: data lagres bare på denne enheten. Koble til Supabase for felles data.</div>
    </div>
    <div v-if="app.avvist.length" class="liten" role="alert" style="background: var(--a-crit-bg); color: var(--a-crit)">
      <div class="wrap py-2 flex flex-col gap-1.5">
        <div><b>{{ app.avvist.length === 1 ? '1 endring er' : app.avvist.length + ' endringer er' }} ikke lagret i databasen.</b> {{ app.avvist.length === 1 ? 'Den' : 'De' }} ligger fortsatt på denne enheten. Meld fra til IK-mat-ansvarlig.</div>
        <div class="flex gap-4 flex-wrap">
          <button class="underline font-semibold" :disabled="sender" @click="provIgjen">{{ sender ? 'Sender …' : 'Prøv igjen' }}</button>
          <button class="underline" @click="visAvvist = !visAvvist">{{ visAvvist ? 'Skjul detaljer' : 'Vis detaljer' }}</button>
        </div>
        <template v-if="visAvvist">
          <ul class="list-disc pl-5">
            <li v-for="(a, i) in app.avvist.slice(0, 15)" :key="i">{{ fmtDate(a.dato) }} {{ a.tid }} · {{ a.tekst }}</li>
          </ul>
          <div v-if="app.avvist.length > 15">… og {{ app.avvist.length - 15 }} til</div>
          <button class="underline self-start" @click="forkast">Forkast endringene</button>
        </template>
      </div>
    </div>
    <div v-else-if="app.feil.length" class="liten" style="background: var(--a-crit-bg); color: var(--a-crit)">
      <div class="wrap py-1.5">Feil mot databasen: {{ app.feil[0].tekst }} <button class="underline ml-1" @click="app.feil.splice(0)">Skjul</button></div>
    </div>

    <main style="padding-bottom: calc(96px + env(safe-area-inset-bottom))">
      <div class="wrap py-4 flex flex-col gap-4">
        <component :is="visning" :key="(app.route.view || app.route.tab) + (app.route.r || '') + (app.route.rs || '') + (app.route.sk || '')" />
        <div v-if="app.modus === 'sky' && app.route.tab === 'rapporter' && !app.route.view" class="liten muted flex gap-2 items-center">
          Innlogget som {{ visBruker(app.bruker?.email) }} · <button class="underline" @click="loggUt">Logg ut</button>
        </div>
      </div>
    </main>

    <nav class="fixed inset-x-0 bottom-0 z-20" style="background: var(--a-surface); border-top: 1px solid var(--a-line); padding-bottom: env(safe-area-inset-bottom)">
      <div class="wrap">
        <BccAppNavigation :items="faner" :active-key="app.route.tab" @select="(f) => go({ tab: f.key })" />
      </div>
    </nav>
    <div v-for="m in app.meldinger" :key="m.id" class="toast" role="status">{{ m.tekst }}</div>
  </template>
</template>
