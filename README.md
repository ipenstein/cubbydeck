# CubbyDeck

A new tab page for Chromium browsers (version 123 and later) and Firefox (140 and later): a board of widgets with bookmarks, search, clock and weather, notes, snippets, calendar, RSS feeds, medication, habits, a pomodoro timer, tab parking and small developer tools. Available in English and German.

No account, no ads, no tracking, no server. Everything you enter stays in your browser profile, see the [privacy policy](https://ipenstein.github.io/cubbytab-privacy/).

![A board with several widgets](store/images/en-1.png)

## Install

The easiest way is the [Chrome Web Store](https://chromewebstore.google.com/detail/gmhnpidceiibffbepdgjojcjbppgnmhm). To run the code from this repository:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and select this folder.
3. To see the board when the browser starts, too: Settings → On startup → Open the New Tab page.

After changing the code, click the reload button of the extension on `chrome://extensions`.

**Export your board before you move the folder.** Chrome derives the ID of an unpacked extension from its path, so in a new place it starts with empty storage.

### Firefox

`node store/build-firefox.mjs` writes the version for Firefox to `dist/firefox/`. To try it, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the `manifest.json` there. Firefox removes it again when it is closed.

## How it works

- There is no build step for Chrome and no dependency, only the tests need Playwright. The version for Firefox has the same code, `store/build-firefox.mjs` only changes the manifest and a few texts. What differs at runtime asks `lib/browser.js`.
- Bookmarks stay in the browser. A bookmark widget shows a folder, sorts it by drag and drop and manages its subfolders.
- The number of columns follows the width of the window or is fixed. Each profile remembers an arrangement per number of columns. Widgets can span several columns (`lib/layout.js`).
- Everything is stored in `chrome.storage.local` (structure: `lib/store.js`). The contents of widgets, timers, the place for the weather, weather data, cached feeds and calendar events are encrypted with AES-GCM (`lib/vault.js`). The key can't be extracted and is kept in IndexedDB of the same browser profile, so this doesn't protect against someone with full access to your user account. Layout, settings, names of profiles and background images are not encrypted. Exported boards are readable unless you protect them with a password (`lib/locked-file.js`).
- Profiles share one pool of widgets, their arrangements tell which belong to them (`lib/board.js`). `getState()` and `update()` in `lib/store.js` only show the current profile. Copying a profile copies its widgets with their contents, except those marked as `shareable` (medication, habits, snippets, parked tabs, feeds, calendars), which both profiles then use.
- To add a type of widget, create a module in `widgets/` and list it in `widgets/index.js`, which describes the interface.
- Alt+K searches bookmarks, notes, snippets and upcoming events of all profiles (`quick-search.js`, `lib/find.js`). It is a shortcut of the browser, so it also works on other pages.
- Calendars are read from iCal links (`lib/calendars.js`). `lib/ical.js` works out repeated events and time zones. It is read-only and has no logins. `lib/reminders.js` notifies before events, if that is turned on for a calendar.
- The pomodoro timer runs in `background.js`. `audio.html` plays the sounds, recordings in the public domain (`sounds/README.md`) and computed noise. The focus mode (`focus-mode.js`) shows only the timer and blurs the background.
- Texts are in `_locales/en` and `_locales/de`.
- The weather comes from [Open-Meteo](https://open-meteo.com/) (free for non-commercial use only). It receives the search text and coordinates rounded to about 1 km, and only if you choose a place.

## Tests

The tests start their own Chromium with the extension and use the board like a person would. They expect the German texts. Set up once:

```bash
cd tests && npm install && npm run setup
```

Run all of them, or only those with a matching name:

```bash
npm test
npm test -- toast
```

`npm run test:firefox` builds the version for Firefox and checks what differs there. `FIREFOX=/path/to/firefox` chooses the browser.

Weather service and search engine are simulated. `node weather.mjs real` asks the real weather service.

## Permissions

| Permission | Used for |
| --- | --- |
| `bookmarks` | Show folders, add, change, move and delete bookmarks and folders |
| `storage` | Save the board and the contents of widgets |
| `unlimitedStorage` | Keeps Chrome from deleting the key and the data when disk space is low |
| `favicon` | Icons of bookmarks from the browser cache |
| `search` | Web search with the default search engine |
| `alarms` | The pomodoro timer, the timers of the clock and reminders of events work without an open tab |
| `notifications` | Tells when a focus time, a break or a timer is over, reminds of events |
| `offscreen` | Invisible page that plays the sounds |
| `tabs`, `tabGroups` (asked for when needed) | Titles, addresses and groups of open tabs for tab parking |
| Access to single websites (asked for when needed) | Load the feeds and calendars you add |
| `activeTab` | Title and address of the page when you click the extension icon |

## License

[MIT](LICENSE). The license covers the code, not the name CubbyDeck and its icon.
