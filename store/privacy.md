# CubbyDeck: Privacy policy

*Deutsche Fassung weiter unten.*

Last updated: 1 January 2027
Contact: Marc Wittenbrink, cubby@wittenbrink.com

CubbyDeck is an extension for Chrome, other Chromium browsers and Firefox that replaces the new tab page with a board of widgets. It has no user accounts, no advertising and no analytics. The developer runs no server and receives none of your data.

## What is stored on your device

Everything is stored in your browser profile and stays there:

- **Layout and settings** of the board, the time of your last export, the names of profiles, the titles of widgets and your background images
- **Contents of widgets:** notes, snippets, parked tabs (title, address, group), addresses of your feeds and which entries you opened, links to your calendars and the events loaded from them
- **Habits**, if you use that widget: their names, how often you want to do them and the days you ticked off in the last year. Depending on what you enter, this can say something about your health.
- **Place for the weather**, if you choose one
- **Medication data**, if you use that widget: medications, intake times, stock and the intakes you ticked off in the last 90 days. This is health data. The widget asks for your consent before you can enter anything.

Contents of widgets, timers, calendar events, medication data and the place are encrypted with AES-GCM (256 bits). The key is kept in the same browser profile, so someone with full access to your user account could still get to the data. Layout, settings, names of profiles and background images are not encrypted.

Bookmarks remain in the browser. CubbyDeck shows them and changes them only when you do so. If you have turned on the sync of your browser, its provider (for example Google or Mozilla) syncs bookmarks according to its own privacy policy.

## What is sent, and to whom

Requests are only made for functions you use. Like any website, the services see your IP address.

- **Weather:** Open-Meteo receives the text of your place search and, after you have chosen a place, its coordinates rounded to about one kilometre. Firefox asks for your consent before anything is sent. See https://open-meteo.com/en/terms
- **Feeds:** CubbyDeck loads the feeds you add directly from their websites. No cookies are sent. Your browser asks you for access to each of these sites.
- **Calendars:** CubbyDeck loads the calendars you add directly from the address you enter, for example from Google. Nothing is sent there except the address itself, and no cookies. Your browser asks you for access to each of these sites. If you turn on reminders for a calendar, it is also loaded while no board is open. Your events are not passed on to anyone, reminders appear as notifications on your computer.
- **Web search:** Your search goes to the default search engine set in your browser.

Your data is not sold, not passed on to others and not used for advertising. The use of information received from Google APIs and Chrome permissions complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.

## Access to tabs

The tab parking widget asks for access to your open tabs. It reads their titles, addresses and groups to show and store them. You can revoke this access in the browser at any time.

## Export

If you export the board, the file contains all contents, including medication data. You can protect it with a password. The file is then encrypted with AES-GCM (256 bits), and the password is not stored anywhere. Without a password, everything in the file is readable, so keep it in a safe place.

## Deleting data

Removing a widget deletes its contents. Events are deleted with the last calendar widget. Uninstalling the extension deletes everything it has stored. Exported files and bookmarks remain.

---

# CubbyDeck: Datenschutzerklärung

Stand: 1. Januar 2027
Kontakt: Marc Wittenbrink, cubby@wittenbrink.com

CubbyDeck ist eine Erweiterung für Chrome, andere Chromium-Browser und Firefox, die die Seite „Neuer Tab“ durch ein Board mit Widgets ersetzt. Es gibt keine Benutzerkonten, keine Werbung und keine Statistik. Der Entwickler betreibt keinen Server und erhält keine deiner Daten.

## Was auf deinem Gerät gespeichert wird

Alles liegt in deinem Browserprofil und bleibt dort:

- **Layout und Einstellungen** des Boards, der Zeitpunkt deines letzten Exports, die Namen der Profile, die Titel der Widgets und deine Hintergrundbilder
- **Inhalte der Widgets:** Notizen, Textbausteine, geparkte Tabs (Titel, Adresse, Gruppe), Adressen deiner Feeds und welche Einträge du geöffnet hast, Links zu deinen Kalendern und die daraus geladenen Termine
- **Gewohnheiten**, falls du dieses Widget nutzt: ihre Namen, wie oft du sie dir vornimmst und die abgehakten Tage des letzten Jahres. Je nachdem, was du einträgst, kann das etwas über deine Gesundheit aussagen.
- **Ort für das Wetter**, falls du einen auswählst
- **Medikamentendaten**, falls du dieses Widget nutzt: Medikamente, Einnahmezeiten, Vorrat und abgehakte Einnahmen der letzten 90 Tage. Das sind Gesundheitsdaten. Das Widget bittet um deine Zustimmung, bevor du etwas eintragen kannst.

Inhalte der Widgets, Timer, Termine, Medikamentendaten und der Ort sind mit AES-GCM (256 Bit) verschlüsselt. Der Schlüssel liegt im selben Browserprofil. Wer vollen Zugriff auf dein Benutzerkonto hat, könnte die Daten also trotzdem lesen. Layout, Einstellungen, Profilnamen und Hintergrundbilder sind nicht verschlüsselt.

Lesezeichen bleiben im Browser. CubbyDeck zeigt sie an und ändert sie nur, wenn du das tust. Hast du die Synchronisierung deines Browsers eingeschaltet, überträgt dessen Anbieter (zum Beispiel Google oder Mozilla) die Lesezeichen nach seiner eigenen Datenschutzerklärung.

## Was an wen übertragen wird

Anfragen gibt es nur für Funktionen, die du nutzt. Wie bei jeder Webseite sehen die Dienste dabei deine IP-Adresse.

- **Wetter:** Open-Meteo erhält den Text deiner Ortssuche und nach der Auswahl die auf etwa einen Kilometer gerundeten Koordinaten. Firefox fragt vor der ersten Übertragung nach deiner Zustimmung. Siehe https://open-meteo.com/en/terms
- **Feeds:** CubbyDeck lädt die Feeds, die du hinzufügst, direkt von deren Webseiten. Cookies werden nicht mitgeschickt. Dein Browser fragt dich für jede dieser Seiten nach dem Zugriff.
- **Kalender:** CubbyDeck lädt die Kalender, die du hinzufügst, direkt von der eingetragenen Adresse, zum Beispiel von Google. Dorthin wird nur die Adresse selbst übertragen, keine Cookies. Dein Browser fragt dich für jede dieser Seiten nach dem Zugriff. Schaltest du für einen Kalender Erinnerungen ein, wird er auch geladen, während kein Board offen ist. Deine Termine werden an niemanden weitergegeben, Erinnerungen erscheinen als Benachrichtigung auf deinem Rechner.
- **Websuche:** Deine Suche geht an die Standardsuchmaschine, die in deinem Browser eingestellt ist.

Deine Daten werden nicht verkauft, nicht an andere weitergegeben und nicht für Werbung verwendet. Die Verwendung von Informationen aus Google-APIs und Chrome-Berechtigungen entspricht der Richtlinie zu Nutzerdaten des Chrome Web Store einschließlich der Anforderungen zur eingeschränkten Verwendung.

## Zugriff auf Tabs

Der Tab-Parkplatz fragt nach dem Zugriff auf deine offenen Tabs. Er liest deren Titel, Adressen und Gruppen, um sie anzuzeigen und zu speichern. Du kannst den Zugriff im Browser jederzeit widerrufen.

## Export

Exportierst du das Board, enthält die Datei alle Inhalte, auch Medikamentendaten. Du kannst sie mit einem Passwort schützen. Die Datei ist dann mit AES-GCM (256 Bit) verschlüsselt, und das Passwort wird nirgends gespeichert. Ohne Passwort ist alles darin lesbar, bewahre sie deshalb an einem sicheren Ort auf.

## Daten löschen

Entfernst du ein Widget, werden seine Inhalte gelöscht. Termine werden mit dem letzten Kalender-Widget gelöscht. Deinstallierst du die Erweiterung, wird alles gelöscht, was sie gespeichert hat. Exportierte Dateien und Lesezeichen bleiben erhalten.
