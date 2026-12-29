# IK-mat Kontroll

Handy-Web-App für die IK-mat-Kontrollrunden bei BCC Event (Ersatz für Mitti/SafetyCulture).
Stack nach BCC-Vorgabe: **Vue 3 + Tailwind + BCC Component Library** (`@bcc-code/component-library-vue`), **PostgreSQL über Supabase**, Hosting auf **Vercel**, Code auf **GitHub**.

| Reiter | Inhalt |
|---|---|
| Plan | Stevne importieren (`_plan_model.json` aus dem IK-MAT-Generator) oder anlegen; pro Tag Stellen auf/zu, Öffnungszeit, Kontrollfenster, HUSK-Hinweise |
| Runde | **Dagens steder** (Standard): alle offenen Stellen des Tages, gegliedert in «Nå – foreslått», «Senere i dag», «Stengt nå» und «Ferdig i dag». Stelle antippen → Checkliste mit Grenzwertprüfung, Pflicht-Notiz/-Foto → «Ferdig» speichert und sperrt; jede Stelle einmal am Tag. Darunter eingeklappt als Ausweg: **Kontrollskift** (Rundekort) und Runde mit mehreren Stellen |
| Avvik | offene/geschlossene Abweichungen, Telegram-Text kopieren, Maßnahme + Schließen |
| Rapporter | Kontrollen je Stevne, nach Tag gruppiert (neuester Tag offen), PDF-Export des ganzen Stevne (Nachweis Mattilsynet) |

Zwei Betriebsarten:
- **Lokaler Testmodus** (ohne Supabase-Schlüssel): alles nur im Browser des Geräts.
- **Sky-Modus** (mit Supabase): gemeinsame Daten für alle Kontrollører, Login mit Benutzername oder E-Mail + Passwort, Fotos im Storage. Änderungen gehen in eine Warteschlange auf dem Gerät und werden gesendet, sobald Netz da ist (Strandsonen/Festplassen).
  - **Vorübergehende Störung** (kein Netz, Supabase antwortet mit 5xx/429, Anmeldung abgelaufen = 401): alles bleibt in der Warteschlange und wird alle 15 Sekunden erneut versucht.
  - **Von der Datenbank abgelehnt** (z. B. Regelverstoß, gesperrte Runde): der Eintrag bleibt auf dem Gerät, oben steht dauerhaft eine rote Zeile «… ikke lagret i databasen» mit «Prøv igjen», Details und «Forkast endringene». Solange dort etwas steht, überschreibt der Datenbankstand die Daten auf dem Gerät nicht. Wird derselbe Eintrag korrigiert, ersetzt die neue Fassung die abgelehnte.
  - Test dazu (nachgestellte Daten-API, 11 Fälle, kein Supabase nötig): `node tests/test_synk.mjs` im App-Ordner.
  - Test des Imports über mehrere Geräte (Tagesplan + Rundekort in jeder Reihenfolge, wiederholt): `node tests/test_import.mjs` – nimmt die lokalen Kopien in `testdata/_lokal` oder einen Ordner als Argument.
  - Test für Löschen, Archiv, Zurückholen (mehrere Geräte), Rechte Kontrollør / IK-mat-ansvarlig, Tagesstatus und «Dagens steder»: `node tests/test_runder.mjs`.
  - Test für mehrere Bilder je Punkt (mit und ohne 0006, alte App-Fassung, fünf hintereinander) und «Ikke aktuelt» bei Temperatur: `node tests/test_bilder.mjs`.
  - **Schichten hängen am Stevne.** Wird das Stevne gelöscht und danach nur der Tagesplan importiert, sind die Schichten weg, bis die Rundekort-Datei erneut importiert wird. Die Rückfrage vor dem Löschen nennt deshalb die Zahl der Schichten.

---

## Einrichtung (einmalig, ca. 30 Minuten)

### 1. GitHub: Repository anlegen
1. Auf github.com → **New repository** → Name `ik-mat-kontroll`, **Private**, ohne README.
2. Auf diesem PC im Ordner `C:\Claude\Mitti_Eigenbau\app`:
   ```bash
   git init -b main
   git add .
   git commit -m "IK-mat Kontroll: erste Version"
   git remote add origin https://github.com/<DEIN-NAME>/ik-mat-kontroll.git
   git push -u origin main
   ```

### 2. Supabase: Datenbank
1. Auf supabase.com Konto anlegen → **New project**: Name `ik-mat-kontroll`, Region **Frankfurt (eu-central-1)**, sicheres DB-Passwort (nur im Passwortmanager ablegen).
2. **SQL Editor** → Inhalt von `supabase/migrations/0001_ikmat_schema.sql` einfügen → **Run**. Danach dasselbe mit `0002_kontrollskift.sql` (Kontrollschichten mit Rundekort) , `0003_slett_runde.sql` (Runden löschen), `0004_ansvarlig.sql` (überholt, durch 0005 ersetzt) und `0005_arkiv.sql` (Archiv und Verlauf) `0006_flere_bilder.sql` (mehrere Bilder je Punkt) `0007_plan_ansvarlig.sql` (Stevne löschen nur IK-mat-ansvarlig) und `0008_roller.sql` (zwei Rollen: Kontrollør / IK-mat-ansvarlig). (Alle dürfen mehrfach laufen.)
3. **Authentication → Sign In / Providers → Email**: aktiviert lassen, **„Allow new users to sign up" ausschalten** – nur angelegte Nutzer kommen rein.
4. **Authentication → Users → Add user → Create new user**: E-Mail + Passwort eintragen, **„Auto Confirm User" anhaken**. So werden die Kontrollører angelegt (zuerst nur du selbst). Es wird keine E-Mail verschickt – das Passwort gibst du der Person selbst.
   **Nur mit Benutzername:** Supabase verlangt eine Adresse, sie muss aber kein echtes Postfach sein. Den Nutzer als `<name>@kmdr.de` anlegen, dann reicht in der App der `<name>` – die Domain ergänzt die App (`src/lib/bruker.js`, Test: `node tests/test_bruker.mjs`). Groß/klein ist egal, volle Adressen gehen weiter. Ein neues Passwort setzt man für solche Zugänge nur in Supabase (es kommt keine Mail an). Den echten Namen nicht ins Repository schreiben.
5. (Login per E-Mail-Link/Code braucht einen eigenen Mailserver/SMTP und ist deshalb für den Test nicht eingebaut.)
6. **Project Settings → API**: `Project URL` und `anon public`-Key kopieren (der anon-Key ist öffentlich, kein Geheimnis – die Regeln in der Datenbank schützen die Daten).

### 3. Vercel: Hosting
1. Auf vercel.com mit GitHub anmelden → **Add New → Project** → Repository `ik-mat-kontroll` importieren.
2. Framework wird als **Vite** erkannt. Unter **Environment Variables** eintragen:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon public key
3. **Deploy** → Adresse z. B. `https://ik-mat-kontroll.vercel.app`.
4. Zurück in Supabase → **Authentication → URL Configuration** → **Site URL** = diese Vercel-Adresse.

Danach: Handy → Adresse öffnen → einloggen → „Zum Startbildschirm hinzufügen".

**Achtung, zwei Repositories (Stand 14.12.2026).** Das Vercel-Projekt `mdr-ikmat` baut aus `mreinh-boop/mdr-ikmat` (privat, von Vercel beim Anlegen erzeugt). Entwickelt wurde in `mreinh-boop/mdr`. Beide haben seit dem 14.12. denselben Verlauf. Live geht nur, was in `mdr-ikmat` auf `main` landet – deshalb immer an beide pushen:
```bash
git push origin main    # mreinh-boop/mdr
git push vercel main    # mreinh-boop/mdr-ikmat → löst den Vercel-Build aus
```
Nach dem Push prüfen, ob unter Vercel → Deployments ein neuer Eintrag «Ready» steht. Sauberer wäre ein einziges Repository (in Vercel unter Settings → Git umhängen oder `mdr` aufgeben).

### 4. Plan laden
Reiter **Plan → Importer plan / rundekort** → `_plan_model.json` aus dem Ordner des Arrangements (z. B. `C:\Claude\IK-MAT\2675_BUK3\`).
Die Datei erzeugt der IK-MAT-Generator (`C:\Claude\IK-MAT\_build\gen_ikmat_plan_*.ps1`); bei geänderten Öffnungszeiten neu erzeugen und erneut importieren (gleiche Stevne-Nr. ersetzt die Planung, Runden bleiben).

### 5. Kontrollschichten mit Rundekort (BUK3 und später)
Wenn die Kontrolle in gebuchten Schichten läuft, erzeugt der IK-MAT-Generator zusätzlich `rundekort_<event>.json` (z. B. `C:\Claude\IK-MAT\2675_BUK3\rundekort_buk3.json`). Diese Datei ist die Quelle – in der App wird nichts doppelt gepflegt.

- **Plan → Importer plan / rundekort** → `_plan_model.json` und `rundekort_*.json` auswählen (beide auf einmal geht). Die Rundekort hängen sich über die Stevne-Nr. an das Stevne.
- **Wiederholbar:** Ändern sich Schichtzeiten oder Prüfpunkte, die Datei neu erzeugen und erneut importieren. Die Schichten werden komplett ersetzt, bereits gemachte Runden bleiben.
- **Runde:** Unter dem Tag stehen die Kontrollskift mit Uhrzeit. Antippen zeigt das Rundekort (Start, Route, Prüfpunkte, Les logg, HUSK, Ved avvik, Grenseverdier), «Start skiftet» macht daraus die Runde. Nachtschichten (z. B. 01:30 Nyttårsnatt) stehen unter beiden Tagen.
- **Prüfpunkte:** Jede Zeile der Karte wird zu «OK / Avvik / Ikke aktuelt» plus einem Zahlenfeld je Messwert (Feldnamen aus `felt_regler` bzw. `felt` am Prüfpunkt). Die Grenze kommt aus dem Text (≥ 72 °C, ≤ +4 °C, ≤ −18 °C, < 10 °C …). Kritisch nach «Ved avvik»: kjøl über +7 °C, frys über −15 °C, warme Speisen unter 48 °C.
- **Pflicht** ist pro Station nur das Foto, dazu Notiz bei Avvik und Foto bei kritisch. Alle anderen Felder dürfen leer bleiben; die App fragt vor dem Speichern einmal nach.
- Im Text der Karten wird «Mitti» beim Import durch «appen» ersetzt.
- **Grenze je Feld:** Steht der Feldname als Etikett vor einer Grenze («kjøl ≤ +4 °C»), gilt diese Grenze. Das Feld «målt» nimmt die Grenze dessen, was laut Text gemessen wird («mål kjølen selv» → kjøl). Sonst gilt die Reihenfolge. Eindeutig wird es mit `{"t": …, "felt": […], "grense": […]}` am Prüfpunkt.
- **«Ved avvik» je Schicht:** `ved_avvik_ccp` (Zusatzzeile für Ofen, Grill, Füllen des Warmhalteschranks) erscheint nur auf Karten, bei denen ein Prüfpunkt oder «Les logg» auf `naar` passt.

**Dagens steder: eine Stelle nach der anderen** (`src/lib/dagsliste.js`). Der Reiter «Runde» zeigt alle Stellen, die im Plan für den Tag offen sind (Schalter «Stengt» im Plan = erscheint nicht).
- **Vorschlag:** «Nå – foreslått», wenn das Kontrollfenster begonnen hat (Kiosk ohne Fenster: 30 min nach Öffnung) oder das Fenster vorbei, die Stelle aber noch offen ist. «Senere i dag» mit «kontroll fra HH:MM». «Stengt nå» = heute zu, nicht kontrolliert. Ein anderer Tag zeigt nur «Ikke kontrollert» und «Ferdig».
- **Prüfen:** Name einmal eintragen (das Gerät merkt ihn), Stelle antippen, Checkliste, «Ferdig – …». Antippen öffnet nur die Checkliste (Entwurf `app.utkast`, `lagUtkast` in `store.js`); gespeichert wird die Prüfung erst mit der ersten Antwort oder dem ersten Bild (`bekreftUtkast`). Wer nur hineinschaut und zurückgeht, hinterlässt nichts und kein «Pågår». Das speichert und sperrt sofort; die Stelle steht dann unter «Ferdig i dag» mit Uhrzeit, Name und OK/Avvik. Antippen zeigt den Bericht, «Igjen» prüft ein zweites Mal (die neueste Prüfung zählt). Zurück ohne «Ferdig» lässt die Prüfung offen («Pågår · Name» in der Liste).
- **Technisch** ist jede Prüfung eine Runde mit genau einer Stelle (`erEnkel()` in `katalog.js`). Avvik, Bilder, Bericht, Verlauf, Archiv, Rechte und Datenbank sind unverändert; keine Migration. Im PDF teilen sich Einzelprüfungen eines Tages die Seiten.
- **Ausweg:** Kontrollskift und «Runde med flere steder» stehen eingeklappt unter «Flere steder i én runde eller kontrollskift». Nach BUK3 entfernen, wenn niemand sie braucht.

**Fotos und «Ikke aktuelt» in der Checkliste** (`Sporsmaal.vue`, `BildeListe.vue`, `KameraVindu.vue`).
- **Foto an jedem Punkt:** Ja/Nein- und Temperaturpunkte haben einen Knopf «📷 Bilde» (freiwillig). Pflichtfotos («Ta bilde», «bilde påkrevd») wie bisher. Unterfelder eines Rundekort-Punkts haben keinen eigenen Knopf, das Foto gehört zum Punkt darüber.
- **Mehrere Fotos auf einmal:** Der Knopf öffnet die Kamera in der App (`getUserMedia`, braucht https). Jedes Antippen des runden Auslösers speichert sofort ein Bild (`fraVideo` in `bilde.js`, gleiche Größe wie bisher: max. 1024 px, JPEG 0,7), unten erscheinen die Vorschauen, «Ferdig» schließt. «Galleri» wählt mehrere vorhandene Fotos. Grenze bleibt 5 je Punkt. Darf die Seite die Kamera nicht nutzen (abgelehnt, kein Kamera, kein https), zeigt das Fenster «Ta bilde med kameraet» = Telefonkamera wie bisher (ein Bild je Antippen).
- **«Ikke aktuelt» bei Temperaturen:** Knopf neben dem Zahlenfeld, z. B. Kühlschrank aus, heute keine Burger. Gespeichert als `verdi = 'ia'` (gleiches Wort wie bei Ja/Nein, Spalte ist Text, keine Migration). Zählt als beantwortet, keine Grenzwertprüfung, kein Avvik; Notiz freiwillig («+ Notat»). Eine eingetippte Zahl ersetzt «Ikke aktuelt», nochmal antippen nimmt es zurück. Bericht und PDF zeigen «Ikke aktuelt».

**Was ist heute schon kontrolliert?** Beim Wählen einer freien Runde zeigt jeder Bereich, wie viele Stellen an dem Tag schon gespeichert sind, wann zuletzt und von wem («2 av 6», «✓ Ferdig», «Pågår»). Kontrollierte Stellen sind grün mit Uhrzeit und nicht vorausgewählt (`src/lib/dagstatus.js`).

**Fünf Ansichten zum Vergleichen (Testphase).** In einer laufenden Schicht steht oben «Test · velg visning». Alle fünf schreiben dieselben Antworten, man kann mitten in der Schicht wechseln; die Wahl merkt sich das Gerät.

| Nr. | Ansicht | Idee | Code |
|---|---|---|---|
| 1 | Liste | Stationsliste, eine Seite je Station, große Knöpfe | `RundeView.vue` + `StasjonView.vue` |
| 2 | Steg for steg | ein Punkt je Bildschirm, springt bei «OK» von selbst weiter | `views/skift/SkiftSteg.vue` |
| 3 | Tidslinje | ganze Schicht auf einer Seite entlang der Uhrzeit, Station klappt auf | `views/skift/SkiftTidslinje.vue` |
| 4 | Rundekort | wie die Papierkarte: Tabelle, Kästchen ✓ / ✗ / –, Zahl in der Spalte | `views/skift/SkiftKort.vue` |
| 5 | Hurtig | nur Zahlen und Abweichungen, der Rest wird mit «Alt annet OK» gespeichert | `views/skift/SkiftHurtig.vue` |

Wenn die Entscheidung gefallen ist: die übrigen Dateien in `views/skift/` und den Umschalter in `RundeView.vue` entfernen (Liste der Ansichten: `src/lib/skiftvis.js`).

**Ohne Internet auf dem PC testen:** `Start-lokal-test.cmd` doppelklicken → Browser öffnet `http://localhost:5174` im Testmodus (keine Datenbank, Daten nur in diesem Browser). Unter **Plan** lädt «Hent BUK3-testdata» die Kopien aus `testdata/_lokal/`.

---

## Entwicklung auf diesem PC
Node liegt portabel unter `C:\Claude\_tools\node` (kein Installer nötig).
```bash
cd C:\Claude\Mitti_Eigenbau\app
C:\Claude\_tools\node\npm.cmd install
C:\Claude\_tools\node\npm.cmd run dev     # http://localhost:5173
C:\Claude\_tools\node\npm.cmd run build   # Ergebnis in dist/
```
Für den Sky-Modus lokal: `.env.example` nach `.env.local` kopieren und die zwei Werte eintragen (`.env.local` wird nicht eingecheckt).

## Aufbau
```
src/lib/katalog.js     Checklisten je Stelle (aus den Mitti-Vorlagen), Grenzwerte, Zuordnung Plan → Checkliste
src/lib/plan.js        Import _plan_model.json, manuelles Stevne, HUSK-Regeln
src/lib/rundekort.js   Import rundekort_*.json, Prüfpunkt → Felder + Grenzen, Schicht → Runde
src/lib/tid.js         Zeitfenster, „åpen nå", Sortierung
src/lib/dagstatus.js   was ist am Tag schon kontrolliert (je Bereich)
src/lib/dagsliste.js   Liste «Dagens steder»: Vorschlag nå / senere / stengt, Einzelprüfungen
src/lib/vurdering.js   Grenzwertprüfung, Pflichtfelder, Status, Telegram-Text
src/lib/pdf.js         PDF-Export (jsPDF), wird erst beim Export geladen
src/data/store.js      Zustand + Aktionen + Offline-Warteschlange
src/data/sky.js        Supabase-Client, Abbildung App ↔ Tabellen
src/views/*.vue        Plan, Runde, Skift (Rundekort), Station, Avvik, Rapporter, Login
supabase/migrations/   0001 Datenbankschema, Zugriffsregeln (RLS), Sperr-Trigger, Foto-Bucket · 0002 Kontrollskift · 0003 Runden löschen · 0004 IK-mat-ansvarlig (durch 0005 ersetzt) · 0005 Archiv + Verlauf · 0006 mehrere Bilder je Punkt · 0007 Stevne löschen nur IK-mat-ansvarlig · 0008 Rollen Kontrollør / IK-mat-ansvarlig
testdata/_lokal/       lokale Testkopien der BUK3-Dateien für «Hent BUK3-testdata», nicht im Repository
```

## Regeln, die die Datenbank selbst durchsetzt
- Gesperrte Runden: Antworten, Stellen und Rundenkopf lassen sich nicht mehr ändern (Trigger) – nur noch das Schließen von Avvik mit Maßnahme.
- Nur eingeloggte, eingeladene Nutzer lesen/schreiben (Row Level Security). Echtes Löschen von Runden ist aus der App nicht möglich, nur das Markieren als gelöscht (siehe nächster Punkt).
- **Runden löschen = ins Archiv** (0003 + 0005 + 0008): «Slett runden» / «Slett skiftet» in der laufenden Runde und im Bericht. Offene Runden darf jeder angemeldete Zugang löschen, gesperrte nur IK-mat-ansvarlig. Name und Grund sind Pflicht (bei gesperrten prüft das auch die Datenbank). Die Runde verschwindet mit ihren Avvik auf allen Geräten aus Berichten und PDF und liegt unter **Rapporter → Arkiv**: voller Bericht mit Antworten, Bildern und Avvik, dazu wer, wann, warum, und «Hent tilbake» (nur IK-mat-ansvarlig).
- **Verlauf** (`runde_logg`, 0005): gesperrt, gelöscht, zurückgeholt, jeweils mit Zeit, Name, Grund und Zugang. Schreibt nur der Trigger `runde_vakt`; aus der App lesbar, aber weder änderbar noch löschbar. Steht im Bericht unter «Historikk». Zurückholen geht auch im SQL Editor: `update runde set slettet = null where id = '…';` (wird als «SQL Editor» vermerkt).
- **Zwei Rollen** (0007 + 0008). Die Rolle hängt am Zugang: IK-mat-ansvarlig = `app_metadata.ansvarlig = true` (Markierung siehe Kopf von 0008, danach ab- und wieder anmelden); alle anderen (der gemeinsame Zugang) sind Kontrollører.
  - **Kontrollør:** Runden gehen, antworten, Bilder, Avvik melden und schließen, Runde sperren, offene Runde löschen; Plan, Berichte, PDF und Archiv ansehen.
  - **IK-mat-ansvarlig:** dazu Plan importieren, «Nytt stevne», Stevne löschen, Tagesplan ändern (Stellen öffnen/schließen, Zeiten, Stellen hinzufügen oder entfernen, «Kopier fra dagen før»), gesperrte Runden löschen, Runden aus dem Archiv zurückholen.
  - Doppelt abgesichert: die App blendet die Knöpfe aus (`ansvarlig()`, `kanSletteRunde()` in `store.js`, im lokalen Testmodus darf jeder alles), die Datenbank lehnt es ab: Regeln «as restrictive» auf `stevne`, `stevne_dag`, `plan_sted` (halten erneutes 0001 aus) und eigener Trigger `runde_rett` (hält erneutes 0005 aus). Abgelehnte Änderungen landen auf dem Gerät unter «ikke lagret». Der SQL Editor darf alles.
  - Grund für den Import: ein neuer Import mit derselben Stevne-Nummer löscht das alte Stevne.
- **Runde verlassen** («‹ Til oversikten»): die Runde bleibt offen, die Übersicht zeigt oben «Påbegynt» mit «Fortsett» (auch Runden anderer Geräte). «Steg for steg» macht an derselben Stelle und demselben Punkt weiter (`S.plass`, nur auf dem Gerät).
- Fotos liegen im privaten Bucket `foto`, Anzeige nur über zeitlich begrenzte Links.
- **Mehrere Bilder je Punkt** (0006, bis 5): das erste steht wie bisher in `svar.foto`, die übrigen in `svar.ekstra_foto` (Liste von Pfaden). Die App fragt einmal je Sitzung, ob die Spalte da ist (`dbHarFlereBilder`), und merkt es sich für den Betrieb ohne Netz; ohne 0006 bleibt es bei einem Bild. Ältere App-Fassungen schreiben nur `foto` und lassen die übrigen Bilder stehen; fehlt das erste, rückt das nächste nach. Bericht und PDF zeigen alle Bilder.

## Bewusst noch nicht drin (nach dem Test / mit IT)
- Login mit BCC-Konto (Entra ID oder BCC Login) statt E-Mail-Code
- Telegram-Meldung bei kritischem Avvik automatisch (braucht kleinen Server-Teil, z. B. .NET auf Cloud Run oder Supabase Edge Function)
- Plan direkt aus Åpningstider/Kjøreplan in SharePoint lesen
- App offline neu starten (Service Worker): Eingaben ohne Netz funktionieren, die App darf ohne Netz aber nicht neu geladen werden
- Archiv der 336 alten Mitti-Inspektionen
