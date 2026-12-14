<script setup>
/* Fellesdelen på rundekortet: På hver stasjon · Ved avvik · Grenseverdier. */
defineProps({
  k: { type: Object, default: () => ({}) },
  vis: { type: Array, default: () => ['hverStasjon', 'vedAvvik', 'grenser'] },
  apen: { type: String, default: '' },
})
const TITLER = { hverStasjon: 'På hver stasjon', vedAvvik: 'Ved avvik', grenser: 'Grenseverdier' }
</script>

<template>
  <template v-for="del in vis" :key="del">
    <details v-if="k?.[del]?.length" class="kort liten" :open="apen === del">
      <summary class="font-semibold">{{ TITLER[del] }}</summary>
      <ul class="mt-2 pl-5 list-disc flex flex-col gap-1.5"><li v-for="t in k[del]" :key="t">{{ t }}</li></ul>
    </details>
  </template>
</template>
