# Eintrag bei addons.mozilla.org (Firefox)

Zum Übertragen in den [Entwicklerbereich](https://addons.mozilla.org/developers/). `node store/build-firefox.mjs` baut das Paket `dist/cubbydeck-firefox-<Version>.zip`. Name und Zusammenfassung kommen aus `_locales`.

- Verbreitung: auf dieser Website (On this site)
- Plattform: nur Firefox, **nicht** Firefox für Android, dort lässt sich die Seite für neue Tabs nicht ersetzen
- Hauptsprache: Englisch, Deutsch auf der Bearbeitungsseite ergänzen
- Kategorien (höchstens drei): Anzeige, Lesezeichen, Tabs
- Lizenz: MIT
- Support-Adresse: cubby@wittenbrink.com
- Support-Website: https://github.com/ipenstein/cubbydeck/issues
- Beschreibung: wie im Chrome Web Store (`listing.md`), nur mit einem anderen ersten Absatz, siehe unten
- Symbol: `icons/128.png`
- Bilder: `en-1` bis `en-5` aus `images/`, 1280 × 800, mit Überschriften, siehe unten. Symbol und Bilder lassen sich erst nach dem Einreichen auf der Bearbeitungsseite hochladen.
- Datenschutzrichtlinie: ja, Text von https://ipenstein.github.io/cubbytab-privacy/ kopieren, dort stehen keine Markdown-Zeichen darin

## Erster Absatz der Beschreibung

Mozilla empfiehlt, das Wichtigste in den ersten 250 Zeichen zu nennen. Der Rest ab „✨“ bleibt gleich.

```text
CubbyDeck replaces the new tab page with your own board: bookmarks, notes, calendar, weather, a pomodoro timer, feeds, and small developer tools. No account, no ads, no tracking, and everything is stored on your device only.
```

```text
CubbyDeck ersetzt die Seite für neue Tabs durch dein eigenes Board: Lesezeichen, Notizen, Kalender, Wetter, Pomodoro-Timer, Feeds und kleine Entwicklerwerkzeuge. Ohne Konto, Werbung oder Tracking, gespeichert wird nur auf deinem Gerät.
```

## Überschriften der Bilder

| Bild | Englisch | Deutsch |
| --- | --- | --- |
| 1 | Your own board in every new tab, in light or dark | Dein eigenes Board in jedem neuen Tab, hell oder dunkel |
| 2 | Focus mode: just the timer and calming sounds | Fokusmodus: nur der Timer und beruhigende Geräusche |
| 3 | Stacked notes, calendar, timers, and parked tabs at a glance | Notizenstapel, Kalender, Timer und geparkte Tabs auf einen Blick |
| 4 | Keep track of your medication and your focus time | Medikamente und Fokuszeiten im Blick behalten |
| 5 | Warm paper look with habits for the whole week | Warmer Papier-Look mit Gewohnheiten für die ganze Woche |

## Quellcode

Die Frage danach kommt gleich nach dem Hochladen des Pakets: **Ja**, denn ein kleines Skript ändert Manifest und Texte. Hochzuladen ist ein ZIP des Repositorys:

```bash
git archive --format=zip -o store/cubbydeck-<Version>-source.zip HEAD -- . ':!store/images' ':!store/wallpapers'
```

## Hinweise für die Prüfung (auf Englisch eintragen)

```text
CubbyDeck replaces the new tab page with a board of widgets. All code is plain, unminified JavaScript without dependencies and without remote code.

Build (made and tested on Linux, Ubuntu on WSL2):
1. Install Node.js 22 or later (https://nodejs.org) and Python 3 (https://www.python.org, already part of most Linux systems). npm is not needed, there are no packages to install.
2. Unpack the source archive and open a terminal in its folder.
3. Run: node store/build-firefox.mjs
4. The result is in dist/firefox/, and as a ZIP file in dist/.

The script copies the files, adapts manifest.json and replaces a few texts in _locales. All scripts are unchanged. Repository: https://github.com/ipenstein/cubbydeck

Data:
- Everything users enter is stored in storage.local only. There is no server of ours and no analytics.
- Weather (optional): the place the user types and its rounded coordinates go to open-meteo.com. This is declared as optional "locationInfo" and requested by a click before the first request.
- Feeds and calendars (optional): downloaded from the addresses the user enters, after requesting host access to that single site.
- Web search: the text goes to the default search engine through browser.search.query(), only when the user submits it.
- tabs and tabGroups (optional): requested by a click in the tab parking widget, stored locally.

To try it: open a new tab. The plus at the top right adds widgets. No account is needed.

The validator warns about offscreen.createDocument: it is only called in Chrome, in Firefox the background page plays the sounds itself.
```
