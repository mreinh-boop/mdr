<script setup>
import { S, go } from '../data/store.js'
import { rundeNavn } from '../lib/katalog.js'
import { fmtDate, fmtTid } from '../lib/tid.js'

/* Slettede runder, sist slettet først. Trykk for hele rapporten, historikken og «Hent tilbake». */
const tilArkiv = { tab: 'rapporter', view: 'arkiv', back: { tab: 'rapporter' }, tittel: 'Arkiv' }
const apne = (r) => go({ tab: 'rapporter', view: 'rapport', r: r.id, back: tilArkiv, tittel: 'Arkiv · ' + fmtDate(r.dato) })
</script>

<template>
  <div v-if="S.arkiv.length" class="liste">
    <button v-for="r in S.arkiv" :key="r.id" class="rad" @click="apne(r)">
      <span class="flex-1 min-w-0">
        <b class="block font-semibold">{{ rundeNavn(r) }} · {{ fmtDate(r.dato) }}</b>
        <span class="block liten muted">{{ r.event }} · {{ r.kontrollor }} · {{ r.steder.filter((x) => x.ferdig).length }}/{{ r.steder.length }} steder</span>
        <span class="block liten">Slettet {{ fmtTid(r.slettet.tid) }}<template v-if="r.slettet.navn"> av {{ r.slettet.navn }}</template></span>
        <span v-if="r.slettet.grunn" class="block liten">Grunn: {{ r.slettet.grunn }}</span>
      </span>
      <span v-if="r.avvik.length" class="pille" :class="r.avvik.some((a) => a.lvl === 'crit') ? 'crit' : 'warn'">{{ r.avvik.length }} avvik</span>
      <span v-else class="pille todo">{{ r.last ? 'Låst' : 'Ikke ferdig' }}</span>
    </button>
  </div>
  <div v-else class="kort muted">Arkivet er tomt. Slettede runder havner her.</div>
</template>
