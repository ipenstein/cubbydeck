# Eintrag im Chrome Web Store

Zum Übertragen ins [Entwickler-Dashboard](https://chrome.google.com/webstore/devconsole). Name und Kurzbeschreibung kommen aus `_locales`, die Bilder liegen in `images/` und entstehen mit `make-images.mjs`.

- Kategorie: Tools (oder „Funktionalität und Benutzeroberfläche“, je nachdem, was das Dashboard anbietet)
- Sprachen: Englisch, Deutsch
- Bilder: `en-1` bis `en-5` und `de-1` bis `de-5` je Sprache, `promo-440x280` als kleine Werbekachel

## Beschreibung (Deutsch)

CubbyTab ersetzt die Seite „Neuer Tab“ durch deine persönliche Startseite: ein Board aus Widgets, das du dir selbst zusammenstellst.

Lesezeichen
• Zeigt Ordner aus deinen Chrome-Lesezeichen als Liste, Kacheln oder Icons
• Neue Lesezeichen über das Symbol neben der Adressleiste oder direkt im Widget

Weitere Widgets
• Uhr mit Wetter, Notizen mit Markdown, Suche mit deiner Standardsuchmaschine
• Feeds: Überschriften aus RSS und Atom, streng nach Zeit
• Tab-Parkplatz: offene Tabs samt Tabgruppen ablegen und später wieder öffnen
• Pomodoro-Timer mit Regen, Meeresrauschen oder weißem Rauschen
• Medikamente: Einnahmen abhaken und den Vorrat im Blick behalten
• Werkzeuge für JSON, Base64, URL, Regex, px/rem, Farben, Kontrast und Unix-Zeit

Dein Board
• Widgets frei verschieben, breiter ziehen und in der Höhe begrenzen
• Helles und dunkles Farbschema, drei Oberflächen, eigenes Hintergrundbild oder Farbverlauf
• Eigene Anordnung für jede Spaltenzahl

Privat
• Kein Konto, keine Werbung, keine Statistik, kein eigener Server
• Widget-Inhalte liegen verschlüsselt in deinem Browserprofil
• Zugriff auf Tabs und auf die Webseiten deiner Feeds nur, wenn du ihn erlaubst
• Export und Import als Datei

Die Wetterdaten stammen von Open-Meteo. Das Medikamenten-Widget ist eine Merkhilfe. Es erinnert nicht aktiv, prüft weder Dosierung noch Wechselwirkungen und ersetzt keine ärztliche Beratung.

## Beschreibung (Englisch)

CubbyTab replaces the new tab page with your own start page: a board of widgets that you arrange yourself.

Bookmarks
• Shows folders of your Chrome bookmarks as a list, tiles or icons
• Add bookmarks with the icon next to the address bar or right in the widget

More widgets
• Clock with weather, notes with Markdown, search with your default search engine
• Feeds: headlines from RSS and Atom, strictly by time
• Tab parking: put open tabs aside with their tab groups and reopen them later
• Pomodoro timer with rain, sea or white noise
• Medication: tick off what you took and keep an eye on your stock
• Tools for JSON, Base64, URLs, regular expressions, px/rem, colors, contrast and Unix time

Your board
• Move widgets freely, make them wider and limit their height
• Light and dark theme, three surfaces, your own background image or a color gradient
• A separate arrangement for each number of columns

Private
• No account, no ads, no analytics, no server of our own
• Contents of widgets are encrypted in your browser profile
• Access to tabs and to the websites of your feeds only if you allow it
• Export and import as a file

Weather data by Open-Meteo. The medication widget is a memory aid. It doesn't remind you actively, doesn't check doses or interactions and doesn't replace medical advice.

## Datenschutz-Tab (auf Englisch eintragen)

### Single purpose

CubbyTab replaces the new tab page with a personal start page on which users arrange widgets with their bookmarks, notes and everyday information.

### Permission justifications

| Permission | Justification |
| --- | --- |
| `bookmarks` | The board shows the bookmark folders the user chooses. The user can add, edit and delete bookmarks there. |
| `storage` | Stores the board, its settings and the contents of the widgets on the device. |
| `unlimitedStorage` | Keeps Chrome from evicting the encryption key and the user's contents when disk space runs low, and leaves room for a background image. |
| `favicon` | Shows the icons of bookmarks from the browser's own cache instead of requesting them from the web. |
| `search` | The search widget runs searches with the default search engine the user has set in Chrome. |
| `activeTab` | When the user clicks the extension icon, title and address of the current page fill in the form for a new bookmark. |
| `alarms` | Ends the phases of the pomodoro timer when no board is open. |
| `notifications` | Tells the user that a focus time or break has ended. |
| `offscreen` | Plays the ambient sound and the bell of the pomodoro timer when no board is open. |
| `tabs`, `tabGroups` (optional) | Only for the tab parking widget, requested there by a click. Reads titles, addresses and groups of open tabs to store them as a list and to restore them. |
| Host permissions (optional) | Only for the feeds widget. Requested for the single website whose RSS or Atom feed the user adds, never for all websites. Used only to download the feed or to find it on that site. |

### Remote code

No, I am not using remote code. All scripts are part of the package. Data from weather service and feeds is only shown as text.

### Privacy policy URL

https://ipenstein.github.io/cubbytab-privacy/

### Data usage

Google zählt auch Daten mit, die nur lokal gespeichert werden. Anzukreuzen sind deshalb:

- **Health information:** Medikamente und Einnahmen
- **Location:** der Ort für das Wetter, vom Nutzer eingegeben
- **Web history:** Titel und Adressen geparkter Tabs
- **User-generated content / website content**, falls angeboten: Notizen, Lesezeichen, Feeds

Alle drei Zusicherungen (kein Verkauf, nur für den Zweck der Extension, nicht für Kreditwürdigkeit) treffen zu.
