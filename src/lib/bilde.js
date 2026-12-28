/* Bilder fra kamera */
/** Komprimer bilde fra kamera til JPEG-dataURL (maks 1024 px). */
export function komprimer(file, maks = 1024) {
  return new Promise((res) => {
    const img = new Image(), url = URL.createObjectURL(file)
    img.onload = () => {
      const k = Math.min(1, maks / Math.max(img.width, img.height)), c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.7))
    }
    img.onerror = () => res('')
    img.src = url
  })
}

/* Flere bilder per punkt: det første står i photo/fotoPath (som før), resten i ekstra: [{photo, fotoPath}]. */
export const MAKS_BILDER = 5

/** Alle bilder for et svar, i rekkefølge. */
export const alleBilder = (a = {}) => [...(a.photo ? [{ photo: a.photo, fotoPath: a.fotoPath }] : []), ...(a.ekstra || []).filter((b) => b.photo)]

/** Endring som gir svaret akkurat disse bildene (tom liste = ingen bilder). */
export function bildePatch(liste) {
  const [forste, ...rest] = liste
  return { photo: forste?.photo, fotoPath: forste?.fotoPath, ekstra: rest.map((b) => ({ photo: b.photo, ...(b.fotoPath ? { fotoPath: b.fotoPath } : {}) })) }
}
