/* Bilder fra kamera */
/** Tegn bilde/video på et lerret, maks `maks` px på lengste side, og gi JPEG-dataURL. */
function tegn(kilde, b, h, maks) {
  if (!b || !h) return ''
  const k = Math.min(1, maks / Math.max(b, h)), c = document.createElement('canvas')
  c.width = Math.round(b * k); c.height = Math.round(h * k)
  c.getContext('2d').drawImage(kilde, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.7)
}

/** Komprimer bilde fra kamera eller galleri til JPEG-dataURL (maks 1024 px). */
export function komprimer(file, maks = 1024) {
  return new Promise((res) => {
    const img = new Image(), url = URL.createObjectURL(file)
    img.onload = () => { URL.revokeObjectURL(url); res(tegn(img, img.width, img.height, maks)) }
    img.onerror = () => res('')
    img.src = url
  })
}

/** Ett bilde av det kameraet viser akkurat nå (kameraet i appen), samme størrelse som komprimer. */
export const fraVideo = (video, maks = 1024) => tegn(video, video.videoWidth, video.videoHeight, maks)

/** Kan nettleseren vise kameraet i appen? (krever https eller localhost) */
export const harKamera = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && (typeof window === 'undefined' || window.isSecureContext !== false)

/* Flere bilder per punkt: det første står i photo/fotoPath (som før), resten i ekstra: [{photo, fotoPath}]. */
export const MAKS_BILDER = 5

/** Alle bilder for et svar, i rekkefølge. */
export const alleBilder = (a = {}) => [...(a.photo ? [{ photo: a.photo, fotoPath: a.fotoPath }] : []), ...(a.ekstra || []).filter((b) => b.photo)]

/** Endring som gir svaret akkurat disse bildene (tom liste = ingen bilder). */
export function bildePatch(liste) {
  const [forste, ...rest] = liste
  return { photo: forste?.photo, fotoPath: forste?.fotoPath, ekstra: rest.map((b) => ({ photo: b.photo, ...(b.fotoPath ? { fotoPath: b.fotoPath } : {}) })) }
}
