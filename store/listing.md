# Eintrag im Chrome Web Store

Zum Übertragen ins [Entwickler-Dashboard](https://chrome.google.com/webstore/devconsole). Name und Kurzbeschreibung kommen aus `_locales`, die Bilder liegen in `images/` und entstehen mit `make-images.mjs`. Herkunft der Fotos darin: `wallpapers/README.md`.

- Kategorie: Tools (oder „Funktionalität und Benutzeroberfläche“, je nachdem, was das Dashboard anbietet)
- Sprachen: Englisch, Deutsch
- Bilder: `en-1` bis `en-5` und `de-1` bis `de-5` je Sprache, `promo-440x280` als kleine Werbekachel

## Beschreibung (Deutsch)

```text
Verwandle jeden neuen Tab in dein persönliches Dashboard. CubbyDeck verbindet ruhige, kontraststarke Oberflächen mit durchdachten Werkzeugen für deinen Alltag und deine Entwicklung – frei konfigurierbar per Drag-and-Drop und mit Fokus auf maximale Lesbarkeit.

✨ Highlights & Widgets im Überblick:

• Modulares Layout: Stelle dir dein Dashboard aus einzelnen Kacheln (Cubbies) genau so zusammen, wie du es brauchst – inklusive eigenem Layout je Spaltenanzahl.

• Dein Look: Nimm durchscheinendes Mica oder warmes Papier, in hell oder dunkel. Die Akzentfarbe passt sich auf Wunsch deinem Hintergrundbild an, und die Schriftgröße stellst du in drei Stufen ein.

• Lesezeichen & App-Launcher: Organisiere deine wichtigsten Links übersichtlich als Liste, Kacheln oder kompaktes App-Raster. Sortiere sie per Drag-and-Drop und verwalte deine Ordner direkt auf dem Board.

• Tab-Parkplatz: Räume deine Tableiste auf, indem du offene Tabs samt Tab-Gruppen zwischenparkst und bei Bedarf wiederherstellst.

• Kleine Entwicklerwerkzeuge: Formatiere JSON, prüfe den Kontrast zweier Farben oder erzeuge ein sicheres Passwort, ohne dafür eine andere Seite zu öffnen.

• Markdown-Notizen: Halte Gedanken, Code-Snippets oder To-dos blitzschnell fest und stapele mehrere farbige Notizen in einem Widget.

• Textbausteine: Bewahre häufig gebrauchte Texte auf und kopiere sie mit einem Klick.

• Schnellsuche: Drücke Alt+K und finde Lesezeichen, Notizen, Textbausteine und Termine an einer Stelle, auch von anderen Seiten aus.

• Profile: Lege getrennte Boards an, zum Beispiel für Arbeit und Privates, und wechsle oben rechts mit einem Klick zwischen ihnen.

• Medikamente & Einnahmeplan: Behalte deine täglichen Einnahmen nach Tageszeit sortiert im Blick, hake einzelne Dosen oder ganze Zeitblöcke ab und verwalte deinen Bestand.

• Gewohnheiten: Hake ab, was du regelmäßig tun möchtest, und sieh auf einen Blick, wie deine Woche läuft.

• Kalender: Sieh deine nächsten Termine aus Google Kalender oder anderen Kalendern mit iCal-Link, als Liste und in einer kleinen Monatsansicht. Auf Wunsch meldet sich CubbyDeck kurz vorher.

• Pomodoro mit Fokusmodus: Blende alles außer dem Timer aus und arbeite zu Regen, Meeresrauschen oder Kaminfeuer. Für nebenbei schrumpft der Timer zu einer kleinen Anzeige am oberen Rand.

• Feeds & Wetter: Lies RSS/Atom-Feeds chronologisch und behalte Uhrzeit, Timer, Wetter (Open-Meteo) und Suche im Blick.

🔒 Fokus auf Geschwindigkeit & Privatsphäre:

CubbyDeck arbeitet ohne Account, Werbung, Tracking oder eigenen Server. Deine Widget-Inhalte werden verschlüsselt lokal in deinem Browser-Profil gespeichert und lassen sich jederzeit als Datei exportieren, auf Wunsch mit Passwort geschützt. Auf Wunsch erinnert dich CubbyDeck daran.

Hinweis: Das Medikamenten-Widget dient ausschließlich als persönliche Gedächtnisstütze. Es sendet keine aktiven Erinnerungen, prüft keine Dosierungen oder Wechselwirkungen und ersetzt keine ärztliche Beratung.
```

## Beschreibung (Englisch)

```text
Turn every new tab into your personal workspace. CubbyDeck pairs calm, high-contrast surfaces with practical everyday and developer utilities—built for effortless readability and fully customizable via drag-and-drop.

✨ Key Features & Widgets:

• Modular Grid Layout: Arrange and resize your personal widget cards (cubbies) to fit your workflow—with separate layouts for each column count.

• Your Look: Pick translucent mica or warm paper, in light or dark. The accent color can follow your background image, and the text comes in three sizes.

• Bookmarks & App Launcher: Keep your favorite sites organized as a list, tiles, or a compact icon grid. Sort them by drag and drop and manage your folders right on the board.

• Tab Parking: Declutter your browser by parking open tabs along with their tab groups and restoring them whenever you need them.

• Small Developer Tools: Format JSON, check the contrast of two colors, or generate a strong password without opening another site.

• Markdown Notes: Capture quick thoughts, snippets, or to-dos, and stack several colored notes in one widget.

• Snippets: Keep texts you often need and copy them with one click.

• Quick Search: Press Alt+K to find bookmarks, notes, snippets, and events in one place, even from other pages.

• Profiles: Set up separate boards, for example for work and private life, and switch between them with one click at the top right.

• Medication Tracker: Keep track of your daily schedule organized by time of day, check off individual doses or entire time slots at once, and monitor your stock.

• Habits: Tick off what you want to do regularly and see at a glance how your week is going.

• Calendar: See your upcoming events from Google Calendar or other calendars with an iCal link, as a list and in a small month view. If you like, CubbyDeck reminds you shortly before.

• Pomodoro with Focus Mode: Hide everything but the timer and work to the sound of rain, waves, or a fire. When you only need a glance, the timer shrinks to a small display at the top.

• Feeds & Weather: Follow RSS/Atom feeds chronologically and keep the time, timers, current weather (Open-Meteo), and search at hand.

🔒 Fast & Privacy-First:

CubbyDeck runs without accounts, ads, analytics, or a server of our own. Your widget contents are stored encrypted inside your browser profile and can be exported or imported as a file anytime, protected with a password if you like. CubbyDeck can also remind you to do so.

Disclaimer: The medication widget is strictly a personal memory aid. It does not send active reminders, check dosages or interactions, and does not replace professional medical advice.
```

## Datenschutz-Tab (auf Englisch eintragen)

### Single purpose

CubbyDeck replaces the new tab page with a personal start page on which users arrange widgets with their bookmarks, notes and everyday information.

### Permission justifications

| Permission | Justification |
| --- | --- |
| `bookmarks` | The board shows the bookmark folders the user chooses. The user can add, edit, move and delete bookmarks and folders there. |
| `storage` | Stores the board, its settings and the contents of the widgets on the device. |
| `unlimitedStorage` | Keeps Chrome from evicting the encryption key and the user's contents when disk space runs low, and leaves room for a background image. |
| `favicon` | Shows the icons of bookmarks from the browser's own cache instead of requesting them from the web. |
| `search` | The search widget runs searches with the default search engine the user has set in Chrome. |
| `activeTab` | When the user clicks the extension icon, title and address of the current page fill in the form for a new bookmark. |
| `alarms` | Ends the phases of the pomodoro timer and the timers of the clock when no board is open, and wakes the extension up for reminders of calendar events the user has turned on. |
| `notifications` | Tells the user that a focus time, a break or a timer has ended, and reminds of calendar events if the user has turned that on. |
| `offscreen` | Plays the ambient sound of the pomodoro timer and the bell of timers when no board is open. |
| `tabs`, `tabGroups` (optional) | Only for the tab parking widget, requested there by a click. Reads titles, addresses and groups of open tabs to store them as a list and to restore them. |
| Host permissions (optional) | Only for the feeds and calendar widgets. Requested for the single website whose RSS or Atom feed or iCal calendar the user adds, never for all websites. Used only to download the feed or calendar, or to find the feed on that site. |

### Remote code

No, I am not using remote code. All scripts are part of the package. Data from weather service, feeds and calendars is only shown as text.

### Privacy policy URL

https://ipenstein.github.io/cubbytab-privacy/

### Data usage

Google zählt auch Daten mit, die nur lokal gespeichert werden. Anzukreuzen sind deshalb:

- **Health information:** Medikamente und Einnahmen, je nach Eingabe auch Gewohnheiten
- **Location:** der Ort für das Wetter, vom Nutzer eingegeben
- **Web history:** Titel und Adressen geparkter Tabs
- **User-generated content / website content**, falls angeboten: Notizen, Lesezeichen, Feeds, Termine aus Kalendern

Alle drei Zusicherungen (kein Verkauf, nur für den Zweck der Extension, nicht für Kreditwürdigkeit) treffen zu.
