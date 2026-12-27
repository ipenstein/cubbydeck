# CubbyDeck

Startseite für Chromium-Browser (ab Version 123): ein Widget-Board mit Lesezeichen, Suche, Uhr, Notizen, Textbausteinen, RSS-Feeds, Medikamenten, Gewohnheiten, Pomodoro-Timer, Tab-Parkplatz und kleinen Entwickler-Werkzeugen.

## Installieren

Am einfachsten aus dem [Chrome Web Store](https://chromewebstore.google.com/detail/gmhnpidceiibffbepdgjojcjbppgnmhm). Den Stand aus diesem Ordner lädst du so:

1. `chrome://extensions` öffnen und den **Entwicklermodus** einschalten.
2. **Entpackte Erweiterung laden** wählen und diesen Ordner angeben. Unter WSL: `\\wsl.localhost\Ubuntu\<Pfad>`
3. Damit das Board auch beim Browserstart erscheint: Einstellungen → Beim Start → „Neuer Tab“-Seite öffnen.

Nach Änderungen am Code auf `chrome://extensions` bei der Erweiterung auf „Neu laden“ klicken.

**Vor dem Verschieben des Ordners das Board exportieren.** Chrome leitet die ID einer entpackten Erweiterung aus dem Pfad ab, am neuen Ort startet sie deshalb mit leerem Speicher.

## Aufbau

- Lesezeichen liegen ausschließlich im Browser. Ein Lesezeichen-Widget zeigt einen Ordner an.
- Die Spaltenzahl richtet sich nach der Fensterbreite oder ist fest. Pro Spaltenzahl merkt sich jedes Profil eine eigene Anordnung. Widgets können mehrere Spalten breit sein (Berechnung: `lib/layout.js`).
- Alles liegt in `chrome.storage.local` (Aufbau: siehe `lib/store.js`). Die Inhalte der Widgets, z. B. Notizen, Medikamente und geparkte Tabs, sind mit AES-GCM verschlüsselt (`lib/vault.js`), der nicht auslesbare Schlüssel liegt in IndexedDB. Dasselbe gilt für den Ort des Wetters, die Wetterdaten und die zwischengespeicherten Feeds. Unverschlüsselt bleiben Layout, Einstellungen, Profilnamen und Hintergrundbilder. Exportierte Boards sind lesbar.
- Mehrere Profile teilen sich einen Vorrat an Widgets, ihre Anordnungen legen fest, welche dazugehören (`lib/board.js`). `getState()` und `update()` in `lib/store.js` zeigen nur das aktuelle Profil. Beim Kopieren eines Profils bleiben Widgets mit `shareable` (Medikamente, Gewohnheiten, Textbausteine, Tab-Parkplatz, Feeds) gemeinsam, alle anderen werden samt Inhalt kopiert. Boards und Sicherungen bis Version 1.20 werden zu einem Profil.
- Neue Widget-Typen: Modul in `widgets/` anlegen und in `widgets/index.js` eintragen, dort ist die Schnittstelle beschrieben.
- Der Pomodoro-Timer läuft in `background.js`, die Geräusche berechnet `lib/sounds.js` und spielt `audio.html` ab. Audiodateien gibt es keine.
- Texte stehen in `_locales/de` und `_locales/en`.
- Das Wetter der Uhr kommt von [Open-Meteo](https://open-meteo.com/) (kostenlos nur für nicht-kommerzielle Nutzung). Übertragen werden nur der Suchtext und die auf etwa 1 km gerundeten Koordinaten, und nur, wenn ein Ort eingestellt wird.
- Kein Build-Schritt, keine Abhängigkeiten (nur die Tests brauchen Playwright).

## Tests

Die Tests starten ein eigenes Chromium mit der Erweiterung und bedienen das Board wie ein Mensch. Einmalig einrichten:

```bash
cd tests && npm install && npm run setup
```

Alle ausführen, oder nur die mit passendem Namen:

```bash
npm test
npm test -- toast
```

Wetterdienst und Suchmaschine werden dabei nachgestellt. `node weather.mjs real` fragt den echten Wetterdienst.

## Berechtigungen

| Berechtigung | Zweck |
| --- | --- |
| `bookmarks` | Ordner anzeigen, Lesezeichen anlegen, ändern und löschen |
| `storage` | Board und Notizen speichern |
| `unlimitedStorage` | Chrome löscht den Schlüssel und die Daten nicht, wenn der Speicherplatz knapp wird |
| `favicon` | Icons der Lesezeichen aus dem Browser-Cache |
| `search` | Websuche mit der Standardsuchmaschine |
| `alarms` | Pomodoro-Timer läuft auch ohne offenen Tab weiter |
| `notifications` | Meldung, wenn eine Fokuszeit oder Pause vorbei ist |
| `offscreen` | Unsichtbare Seite, die Hintergrundgeräusche und Gong abspielt |
| `tabs`, `tabGroups` (erst auf Nachfrage) | Titel, Adressen und Gruppen offener Tabs für den Tab-Parkplatz |
| Zugriff auf einzelne Webseiten (erst auf Nachfrage) | Feeds der Seiten laden, die im Feed-Widget eingetragen werden |
| `activeTab` | Titel und Adresse der Seite beim Klick auf das Extension-Icon |

## Chrome Web Store

Texte, Begründungen der Berechtigungen, Datenschutzerklärung und Bilder liegen in `store/`. Das Paket enthält weder `store/` noch `tests/`:

```sh
git archive --format=zip -o cubbydeck.zip HEAD -- . ':!store' ':!tests' ':!.gitignore'
```
