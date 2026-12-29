<script setup>
/* Kameraet i appen: flere bilder etter hverandre uten å åpne kameraet på nytt.
   Hvert bilde lagres med en gang (emit 'foto'), «Ferdig» lukker bare vinduet.
   Får appen ikke bruke kameraet, finnes telefonens kamera og galleriet som før. */
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { komprimer, fraVideo } from '../lib/bilde.js'

const props = defineProps({ igjen: { type: Number, default: 1 }, tittel: { type: String, default: '' } })
const emit = defineEmits(['foto', 'lukk'])
const video = ref(null)
const klar = ref(false)
const feil = ref('')
const tatt = ref([])
const blink = ref(false)
let strom = null
let lukket = false

async function start() {
  feil.value = ''; klar.value = false
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } })
    // vinduet ble lukket mens vi ventet på kameraet: slå det av igjen
    if (lukket) { s.getTracks().forEach((t) => t.stop()); return }
    strom = s
    s.getVideoTracks().forEach((t) => { t.onended = () => { klar.value = false; feil.value = 'Kameraet stoppet.' } })
    video.value.srcObject = s
    await video.value.play()
    klar.value = true
  } catch (e) {
    stopp()
    if (lukket) return
    feil.value = e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
      ? 'Appen får ikke bruke kameraet. Tillat kamera for nettsiden, eller bruk knappen under.'
      : 'Kameraet kunne ikke åpnes. Bruk knappen under.'
  }
}
function stopp() {
  strom?.getTracks().forEach((t) => { t.onended = null; t.stop() })
  strom = null
}

function knips() {
  if (!klar.value || props.igjen <= 0) return
  const d = fraVideo(video.value)
  if (!d) return
  tatt.value.push(d)
  emit('foto', d)
  blink.value = true
  setTimeout(() => { blink.value = false }, 150)
  navigator.vibrate?.(30)
}

async function fraFil(e) {
  const filer = [...e.target.files].slice(0, Math.max(props.igjen, 0))
  e.target.value = ''
  for (const f of filer) {
    const d = await komprimer(f)
    if (d) { tatt.value.push(d); emit('foto', d) }
  }
}

function lukk() { lukket = true; stopp(); emit('lukk') }
const tast = (e) => { if (e.key === 'Escape') lukk() }

const status = computed(() => {
  const n = tatt.value.length
  if (props.igjen <= 0) return `${n ? n + (n === 1 ? ' bilde lagret · ' : ' bilder lagret · ') : ''}Ikke plass til flere bilder på dette punktet.`
  if (n) return `${n} ${n === 1 ? 'bilde' : 'bilder'} lagret`
  return klar.value ? 'Ta så mange bilder du trenger, trykk «Ferdig» til slutt.' : ''
})

onMounted(() => { document.addEventListener('keydown', tast); start() })
onBeforeUnmount(() => { lukket = true; document.removeEventListener('keydown', tast); stopp() })
</script>

<template>
  <Teleport to="body">
    <div class="kamera" role="dialog" aria-modal="true" aria-label="Kamera">
      <div v-if="tittel" class="kamera-topp">{{ tittel }}</div>
      <video ref="video" class="kamera-bilde" playsinline muted autoplay />
      <div v-if="blink" class="kamera-blink" />
      <div v-if="feil" class="kamera-feil">
        <p>{{ feil }}</p>
        <span v-if="igjen > 0" class="filknapp kamera-hvit">📷 Ta bilde med kameraet<input type="file" accept="image/*" capture="environment" aria-label="Ta bilde med kameraet" @change="fraFil" /></span>
        <button v-if="feil === 'Kameraet stoppet.'" type="button" class="kamera-side" @click="start">Start kameraet igjen</button>
      </div>
      <div class="kamera-bunn">
        <div class="kamera-tatt">
          <img v-for="(b, k) in tatt.slice(-5)" :key="tatt.length - k" :src="b" alt="" />
        </div>
        <div class="kamera-knapper">
          <span class="filknapp kamera-side" :class="{ av: igjen <= 0 }">Galleri<input type="file" accept="image/*" multiple aria-label="Velg bilder fra galleriet" :disabled="igjen <= 0" @change="fraFil" /></span>
          <button type="button" class="kamera-utloser" :disabled="!klar || igjen <= 0" aria-label="Ta bilde" @click="knips" />
          <button type="button" class="kamera-side kamera-ferdig" @click="lukk">{{ tatt.length ? 'Ferdig' : 'Lukk' }}</button>
        </div>
        <span class="kamera-tekst" aria-live="polite">{{ status }}</span>
      </div>
    </div>
  </Teleport>
</template>
