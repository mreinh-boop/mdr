// Test der Anmeldung mit Benutzername (src/lib/bruker.js).
// Aufruf im App-Ordner: node tests/test_bruker.mjs
import { tilEpost, visBruker, erAnsvarlig, BRUKERDOMENE } from '../src/lib/bruker.js'

let feil = 0
const sjekk = (navn, fikk, ventet) => { const ok = fikk === ventet; if (!ok) feil++; console.log(`${ok ? 'ok  ' : 'FEIL'}  ${navn}${ok ? '' : `  → ${JSON.stringify(fikk)} statt ${JSON.stringify(ventet)}`}`) }

sjekk('Benutzername wird ergänzt', tilEpost('navn'), `navn@${BRUKERDOMENE}`)
sjekk('Großschreibung und Leerzeichen vom Handy stören nicht', tilEpost(' Navn '), `navn@${BRUKERDOMENE}`)
sjekk('Punkt, Strich und Ziffer sind erlaubt', tilEpost('ik-mat.2'), `ik-mat.2@${BRUKERDOMENE}`)
sjekk('volle Adresse bleibt', tilEpost('fornavn.etternavn@example.no'), 'fornavn.etternavn@example.no')
sjekk('volle Adresse mit der eigenen Domain bleibt', tilEpost(`navn@${BRUKERDOMENE}`), `navn@${BRUKERDOMENE}`)
sjekk('leer wird abgewiesen', tilEpost('  '), null)
sjekk('nichts eingetragen wird abgewiesen', tilEpost(null), null)
sjekk('Leerzeichen im Namen wird abgewiesen', tilEpost('ik mat'), null)
sjekk('halbe Adresse wird abgewiesen', tilEpost('navn@'), null)
sjekk('Adresse ohne Endung wird abgewiesen', tilEpost('navn@kmdr'), null)
sjekk('Anzeige ohne ergänzte Domain', visBruker(`navn@${BRUKERDOMENE}`), 'navn')
sjekk('Anzeige fremder Adressen unverändert', visBruker('fornavn@example.no'), 'fornavn@example.no')
sjekk('Anzeige ohne Adresse ist leer', visBruker(undefined), '')
sjekk('IK-mat-ansvarlig: markierter Zugang', erAnsvarlig({ app_metadata: { ansvarlig: true } }), true)
sjekk('IK-mat-ansvarlig: gemeinsamer Zugang nicht', erAnsvarlig({ app_metadata: { provider: 'email' } }), false)
sjekk('IK-mat-ansvarlig: Markierung als Text zählt nicht', erAnsvarlig({ app_metadata: { ansvarlig: 'true' } }), false)
sjekk('IK-mat-ansvarlig: nicht angemeldet', erAnsvarlig(null), false)
sjekk('IK-mat-ansvarlig: selbst setzbare Angaben (user_metadata) zählen nicht', erAnsvarlig({ user_metadata: { ansvarlig: true } }), false)

console.log(feil ? `\n${feil} Fehler` : '\nalle Prüfungen ok')
process.exit(feil ? 1 : 0)
