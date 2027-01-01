# Eintrag bei addons.mozilla.org (Firefox)

Zum Übertragen in den [Entwicklerbereich](https://addons.mozilla.org/developers/). `node store/build-firefox.mjs` baut das Paket `dist/cubbydeck-firefox-<Version>.zip`. Name und Zusammenfassung kommen aus `_locales`.

- Verbreitung: auf dieser Website (On this site)
- Plattform: nur Firefox, **nicht** Firefox für Android, dort lässt sich die Seite für neue Tabs nicht ersetzen
- Kategorien: Tabs, Lesezeichen (je nachdem, was die Auswahl anbietet)
- Lizenz: MIT
- Support-Adresse: cubby@wittenbrink.com
- Support-Website: https://github.com/ipenstein/cubbydeck/issues
- Beschreibung: dieselben Texte wie im Chrome Web Store, siehe `listing.md`, als deutsche und englische Fassung
- Bilder: `en-1` bis `en-5` und `de-1` bis `de-5` aus `images/`, 1280 × 800
- Datenschutzerklärung: ja, Text aus `privacy.md`, auch unter https://ipenstein.github.io/cubbytab-privacy/

## Quellcode

Auf die Frage nach Werkzeugen, die Dateien erzeugen: **Ja**, denn ein kleines Skript ändert Manifest und Texte. Hochzuladen ist ein ZIP des Repositorys:

```bash
git archive --format=zip -o dist/cubbydeck-source.zip HEAD -- . ':!store/images' ':!store/wallpapers'
```

## Hinweise für die Prüfung (auf Englisch eintragen)

```text
CubbyDeck replaces the new tab page with a board of widgets. All code is plain, unminified JavaScript without dependencies and without remote code.

Build: "node store/build-firefox.mjs" (Node 22 or later and Python 3, no packages to install) copies the files to dist/firefox/, adapts manifest.json and replaces a few texts in _locales. All scripts are unchanged. Repository: https://github.com/ipenstein/cubbydeck

Data:
- Everything users enter is stored in storage.local only. There is no server of ours and no analytics.
- Weather (optional): the place the user types and its rounded coordinates go to open-meteo.com. This is declared as optional "locationInfo" and requested by a click before the first request.
- Feeds and calendars (optional): downloaded from the addresses the user enters, after requesting host access to that single site.
- Web search: the text goes to the default search engine through browser.search.query(), only when the user submits it.
- tabs and tabGroups (optional): requested by a click in the tab parking widget, stored locally.

To try it: open a new tab. The plus at the top right adds widgets. No account is needed.

The validator warns about offscreen.createDocument: it is only called in Chrome, in Firefox the background page plays the sounds itself.
```
