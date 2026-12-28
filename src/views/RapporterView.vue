<script setup>
import { ref, computed } from 'vue'
import { BccButton } from '@bcc-code/component-library-vue'
import { S, app, go, melding } from '../data/store.js'
import { rundeNavn, erEnkel } from '../lib/katalog.js'
import { fmtDate, ukedag } from '../lib/tid.js'
import { fotoDataUrl } from '../data/sky.js'

/** Runder gruppert per stevne (event-navn), nyeste stevne først. */
const grupper = computed(() => {
  const m = new Map()
  S.runder.forEach((r) => { const k = (r.event || 'Uten navn').trim(); if (!m.has(k)) m.set(k, []); m.get(k).push(r) })
  // innen dagen etter klokkeslett: skiftstart, ellers når første sted ble kontrollert
  const kl = (r) => r.skift?.fra || r.steder.find((x) => x.tid)?.tid || r.lastTid || '99'
  return [...m.entries()].map(([navn, runder]) => {
    const sortert = runder.slice().sort((a, b) => a.dato.localeCompare(b.dato) || kl(a).localeCompare(kl(b)) || a.tpl.localeCompare(b.tpl))
    const dager = []
    sortert.forEach((r) => { if (dager.at(-1)?.dato !== r.dato) dager.push({ dato: r.dato, runder: [] }); dager.at(-1).runder.push(r) })
    return { navn, runder: sortert, dager }
  }).sort((a, b) => b.runder[b.runder.length - 1].dato.localeCompare(a.runder[a.runder.length - 1].dato))
})
const avvikIDag = (d) => { const ids = new Set(d.runder.map((r) => r.id)); return S.avvik.filter((a) => ids.has(a.runde)).length }
const avvikFor = (g) => { const ids = new Set(g.runder.map((r) => r.id)); return S.avvik.filter((a) => ids.has(a.runde)) }
const lager = ref(null)

function apne(r) {
  if (!r.last && erEnkel(r)) { S.aktiv = r.id; go({ tab: 'runde', view: 'stasjon', r: r.id, rs: r.steder[0].id, back: { tab: 'rapporter' }, tittel: r.steder[0].def.navn }); return }
  if (!r.last) { S.aktiv = r.id; go({ tab: 'runde' }); return }
  go({ tab: 'rapporter', view: 'rapport', r: r.id, back: { tab: 'rapporter' }, tittel: 'Rapport · ' + fmtDate(r.dato) })
}
async function pdf(g) {
  lager.value = g.navn
  try {
    const { lagStevnePdf } = await import('../lib/pdf.js')
    const { doc, filnavn } = await lagStevnePdf(g, S.avvik, (p) => (app.modus === 'sky' ? fotoDataUrl(p) : p))
    doc.save(filnavn)
  } catch (e) { melding('PDF kunne ikke lages: ' + (e.message || e)) }
  finally { lager.value = null }
}
</script>

<template>
  <section v-for="g in grupper" :key="g.navn" class="flex flex-col gap-3">
    <div class="kort flex flex-col gap-2">
      <span class="overtekst">Stevne</span>
      <h2 class="tittel">{{ g.navn }}</h2>
      <div class="kv">
        <span class="muted">Periode</span><span class="mono">{{ fmtDate(g.runder[0].dato) }}{{ g.runder.at(-1).dato !== g.runder[0].dato ? ' – ' + fmtDate(g.runder.at(-1).dato) : '' }}</span>
        <span class="muted">Kontroller</span><span class="mono">{{ g.runder.length }} ({{ g.runder.filter((r) => !r.last).length }} pågår)</span>
        <span class="muted">Avvik</span><span class="mono">{{ avvikFor(g).length }} · {{ avvikFor(g).filter((a) => a.lvl === 'crit').length }} kritiske · {{ avvikFor(g).filter((a) => a.status === 'åpen').length }} åpne</span>
      </div>
      <BccButton :label="lager === g.navn ? 'Lager PDF …' : 'Eksporter hele stevnet som PDF'" :loading="lager === g.navn" fluid @click="pdf(g)" />
    </div>
    <details v-for="(d, n) in g.dager.slice().reverse()" :key="d.dato" class="flex flex-col gap-2" :open="n === 0">
      <summary class="overtekst" style="cursor: pointer">{{ ukedag(d.dato) }} {{ fmtDate(d.dato) }} · {{ d.runder.length }} {{ d.runder.length === 1 ? 'kontroll' : 'kontroller' }}<template v-if="avvikIDag(d)"> · {{ avvikIDag(d) }} avvik</template></summary>
    <div class="liste mt-2">
      <button v-for="r in d.runder" :key="r.id" class="rad" @click="apne(r)">
        <span class="flex-1 min-w-0">
          <b class="block font-semibold">{{ rundeNavn(r) }}</b>
          <span class="liten muted">{{ r.kontrollor }}<template v-if="erEnkel(r)"><template v-if="r.steder[0].tid"> · kl. {{ r.steder[0].tid }}</template></template><template v-else> · {{ r.steder.filter((x) => x.ferdig).length }}/{{ r.steder.length }} steder</template></span>
        </span>
        <span v-if="!r.last" class="pille todo">Pågår</span>
        <span v-else-if="S.avvik.some((a) => a.runde === r.id && a.lvl === 'crit')" class="pille crit">{{ S.avvik.filter((a) => a.runde === r.id).length }} avvik</span>
        <span v-else-if="S.avvik.some((a) => a.runde === r.id)" class="pille warn">{{ S.avvik.filter((a) => a.runde === r.id).length }} avvik</span>
        <span v-else class="pille ok">OK</span>
      </button>
    </div>
    </details>
  </section>
  <div v-if="!grupper.length" class="kort muted">Ingen runder ennå. Start en runde under «Runde».</div>
  <div class="liste">
    <button class="rad" @click="go({ tab: 'rapporter', view: 'arkiv', back: { tab: 'rapporter' }, tittel: 'Arkiv' })">
      <span class="flex-1 min-w-0">
        <b class="block font-semibold">Arkiv</b>
        <span class="liten muted">Slettede runder: hvem, når og hvorfor</span>
      </span>
      <span class="pille todo">{{ S.arkiv.length }}</span>
    </button>
  </div>
</template>
