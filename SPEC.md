# Anti-Slop for YouTube — specification

The source of truth. Code is generated from it (see [README.md](README.md)),
must avoid the traps in [PITFALLS.md](PITFALLS.md) and pass
[ACCEPTANCE.md](ACCEPTANCE.md). Anything not fixed here is up to the
implementer.

## 1. Goal

A browser extension that hides AI-generated "slop" videos on YouTube and always
says **why**, with a one-click way to undo it.

- **Trustworthy.** Small, readable, dependency-free code that follows §9.
- **YouTube's own signals first.** Its "Made with AI" disclosure beats
  guessing; channel lists and keywords fill the gaps.
- **Cheap.** No work on cards the user never sees, bounded network use, caches
  that expire.

## 2. Scope

- **Sites:** `www.youtube.com` and `m.youtube.com`. Not the native apps,
  `music.youtube.com` or YouTube Kids.
- **Browsers:** Chrome desktop ≥ 121 (Manifest V3), Firefox desktop ≥ 140,
  Firefox for Android ≥ 142.
- **Pages:** home, search, watch-page sidebar, channel pages, Shorts cards in
  feeds. Not the Shorts player, not comments.
- **Language:** English UI and code; users add keywords in their own
  language.

## 3. Features

### 3.1 Detection (in this order; the first hit wins)

1. **Trusted channel** → never hidden, whatever the switches below say.
2. **Channel lists:** *my blocklist* (channels the user blocked with one
   click), then *subscribed lists*: remote plain-text files, one channel per
   line (`/@Handle`, `/channel/UC…` or a full URL), `#` comments. Default
   subscription:
   `{ url: "https://raw.githubusercontent.com/NikoboiNFTB/DeSlop/refs/heads/main/block/list.txt", name: "DeSlop", enabled: true }`.
3. **YouTube AI label:** the "How this was made" disclosure found by the deep
   check (§5.3), or a badge on the card whose text or `aria-label` contains
   "Made with AI", "AI-generated" or "Altered or synthetic content" in any
   case. The badge is a best guess: in December 2026 no card had one, only
   the watch page of an AI video did ("AI", labelled "AI: Content was made
   with AI").
4. **Keywords** in the title, then in the channel name (§5.2). Defaults:
   `ai generated, ai-generated, made with ai, ai film, ai short film, ai movie,
   ai animation, ai cover, ai art, #ai, #aiart, #aigenerated, #aivideo,
   #aianimation, #aimusic, #aifilm, #aishorts, #sora, #veo3, #midjourney,
   #suno, #klingai`.

Settings switch each source off: `channels`, `labels`, `deepCheck`,
`keywords`. `labels` covers the badge and the deep-check verdict; `deepCheck`
only decides whether watch pages are fetched. With `labels` off nothing is
fetched.

### 3.2 What the user sees

- **Placeholder mode** (default): the card keeps its place under a veil with
  "Hidden by Anti-Slop", the reason, the channel name and the buttons **Show**
  and **Unblock channel** (if the user blocked it) or **Trust channel**
  (otherwise). **Hide mode:** flagged cards disappear.
- **⛔ button** on every visible, non-trusted card with a known channel: one
  click blocks the channel and never navigates. Shown on hover on desktop,
  always (semi-transparent) on touch devices.
- **Toolbar badge:** the number of videos hidden on the tab.
- **Popup:** on/off switch, the hidden count, the channel of the current
  channel or watch page with Block/Unblock and Trust/Stop trusting, mode
  switch, link to settings. An "Allow on YouTube" warning appears only when the
  extension has access to neither YouTube host.
- **Settings page** (in a tab): checks, mode and ⛔ on/off; blocked and trusted
  channels (add by link or `@handle`, filter, remove); keywords (one per line,
  restore defaults); subscribed lists (add by URL, on/off, update now, remove,
  with count, last update and error); backup export and import; "Forget
  checked videos", which clears the deep-check cache.

### 3.3 Backup

```json
{ "format": "anti-slop-backup", "version": 1, "exportedAt": "<ISO date>",
  "settings": {}, "myChannels": {}, "trustedChannels": {}, "subscriptions": [] }
```

Import validates and merges: channel keys are re-normalized, settings are
merged over the current ones (missing keywords keep the current list), and
subscriptions from hosts other than the default list's are imported
**disabled**.

## 4. Architecture

Plain JavaScript: no framework, bundler or runtime dependency. The generated
project lives in `build/`. The extension itself must be in `build/extension`,
where the acceptance tests look for it; the unit tests (ACCEPTANCE, Level 2)
and the Firefox build script (§4.2) sit next to it.

### 4.1 Components

Paths are relative to `build/extension/`. They are a suggestion, except
those in §7.

- **`shared/core.js`** — pure logic with no DOM or extension APIs, one frozen
  global loaded by the worker, the content script and the pages: channel keys,
  list parsing, keyword matcher, disclosure detection, video ids, card
  evaluation, reason texts.
- **`shared/settings.js`** — the only module that knows the storage layout.
  Merges stored values with defaults and keeps concurrent updates from
  overwriting each other (PITFALLS 21).
- **`background.js`** — refreshes subscribed lists (on install, on startup and
  when a content script asks; max age 24 h), prunes the deep-check cache
  daily, sets the per-tab badge and, on install or update, injects the content
  scripts into open YouTube tabs (Chrome only, PITFALLS 15). There is no
  `alarms` permission: the periodic jobs run when the worker wakes and compare
  `fetchedAt` / `lastPrune` with the clock.
- **`content/page-bridge.js`**, MAIN world — passive: no selectors of its own,
  no network. The content script marks the cards it wants read and fires a DOM
  event. For each marked card the bridge finds the channel in the component
  data (PITFALLS 5, 6) and writes `data-antislop-ch-id`, `-ch-url`,
  `-ch-name` and, last, `-ch-for` (the video id) on the card.
- **`content/content.js`**, isolated world — finds the cards, evaluates them,
  renders the veil or ⛔, runs the deep-check queue, answers the popup's "page
  info" request and reports the hidden count to the background. It reacts to
  `storage.onChanged`, so changes to lists and settings need no messaging.

### 4.2 Manifests

- **Chrome:** `background.service_worker`. Permissions: `storage`,
  `scripting`. Host permissions: `https://www.youtube.com/*`,
  `https://m.youtube.com/*`, `https://raw.githubusercontent.com/*`. Optional
  host permissions: `https://*/*`, requested when the user adds a list hosted
  elsewhere. Two content scripts at `document_start`: the bridge
  (`world: "MAIN"`), and core + settings + content with the CSS.
  `action.default_popup`, `options_ui` with `open_in_tab: true`,
  `minimum_chrome_version: "121"`.
- **Firefox:** a build script (suggested: `build/scripts/build-firefox.mjs`)
  copies the extension to `build/dist/firefox/` and rewrites the manifest:
  `background.scripts` instead of the service worker, no
  `minimum_chrome_version`, and `browser_specific_settings` with
  `gecko: { id, strict_min_version: "140.0", data_collection_permissions: { required: ["none"] } }`
  and `gecko_android: { strict_min_version: "142.0" }`.
- **Gecko id:** a random UUID in braces, one line in `gecko-id.txt` at the
  repository root. The file is git-ignored and outside `build/`, so it
  survives regeneration; the build script reads it and creates it only when it
  is missing. To Firefox a new id is a different add-on, and
  addons.mozilla.org binds an id to the first account that submits it, so
  never use a shared or name-based id.

## 5. Behaviour

### 5.1 Channel keys

Every channel reference is normalized to one key:

| Input | Key |
| --- | --- |
| `https://www.youtube.com/@Some.Channel/videos?view=0`, `https://m.youtube.com/@Some.Channel`, `youtube.com/@some.channel`, `@SOME.channel` | `@some.channel` |
| `/@%CE%9A%CE%B1%CE%BD%CE%AC%CE%BB%CE%B9` | `@κανάλι` (decoded, NFC, lower case) |
| `UCtuyCI2Yp0OKjSeVD7qzHCg`, `/channel/UCtuyCI2Yp0OKjSeVD7qzHCg/about` | `channel/UCtuyCI2Yp0OKjSeVD7qzHCg` (case kept) |
| `https://www.youtube.com/c/SomeName`, `/user/OldName` | `c/somename`, `user/oldname` |
| `/watch?v=…`, `/shorts/…`, `/results?…`, `/channel/notanid`, `/@`, `https://example.com/@x`, free text | not a channel |

A card may yield several keys (handle and id); a match on any of them counts.
Stored channels keep `{ name, aliases[], addedAt }`, so a block made by handle
also matches cards that expose only the id.

### 5.2 Keywords

Text is normalized with NFKC (which also catches full-width and stylized
letters) and lower-cased. A plain entry matches as a whole
word or phrase with Unicode-aware boundaries
(`(?<![\p{L}\p{M}\p{N}_])…(?![\p{L}\p{M}\p{N}_])`): `ai art` matches "AI Art
compilation" but not "ai artist" or "brain art", and `#ai` does not match
"#aiart". An entry written as `/pattern/flags` is a regular expression, run
on the same normalized text; invalid ones are reported on the settings page
and ignored.

### 5.3 Deep check

Only the watch page carries the disclosure, and fetching it for every card of
a feed gets the user rate-limited. So, only for cards that are on screen
(IntersectionObserver, ~300 px margin) and not decided by anything else:

- fetch `/watch?v=<id>` from the content script with `credentials: "omit"`;
  when the verdict is *unknown*, retry once with `"same-origin"`;
- at most 2 requests in flight; on HTTP 429 pause all checks for 5 minutes;
  retry *unknown* after 10 minutes and errors after 1 minute;
- cache verdicts (§6): "ai" for 30 days, "none" for 3 days, *unknown* never;
- skip cards whose video link has a `list` parameter: a playlist or mix stands
  for many videos.

The verdict comes from the HTML. Find the object
`howThisWasMadeSectionViewModel":{` (raw JSON on desktop, `\x22`-escaped on
mobile) and look only inside it (PITFALLS 1–3):

- **ai** — it links the help article `answer/15447836`, or its header is
  "Made with AI" or "Altered or synthetic content";
- **unknown** — the HTML has no `ytInitialData` at all (consent page, error
  page, empty answer);
- **none** — anything else, "Auto-dubbed" included.

### 5.4 Scanning

- One `MutationObserver` on the document (child list, subtree, and the
  attributes `href`, `title`, `data-antislop-ch-for`), throttled to one scan
  per ~200 ms; rescan on `yt-navigate-finish` and `pageshow`.
- All YouTube selectors sit in one block at the top of the content script;
  §10 tells how to find them. Of nested card elements only the outermost is
  processed.
- The video id is in the card's first `/watch?v=`, `/shorts/` or `/live/`
  link; lockups also carry it in a `content-id-<id>` class.
- A card with no channel anywhere (§10) is judged by labels and keywords only
  and gets no ⛔. On a channel page the popup handles the page's own channel.
- A per-card signature (state version, video id, channel keys, title, channel
  name, label, cached verdict) lets unchanged cards be skipped, and a "Show"
  reveal is bound to the video id (PITFALLS 9).

### 5.5 Lists

The background fetches subscribed lists over `https` only, with a 20 s timeout
and a 2 MB limit, and parses them as plain text. On failure it keeps the last
good copy and stores the error for the settings page. Cached lists of deleted
subscriptions are removed.

## 6. Data model (`storage.local`)

| Key | Shape |
| --- | --- |
| `settings` | `{ enabled: bool, mode: "placeholder" \| "hide", showBlockButton: bool, keywords: string[], checks: { channels, labels, deepCheck, keywords: bool } }` |
| `myChannels` | `{ [key]: { name, aliases: string[], addedAt: number } }` |
| `trustedChannels` | same shape as `myChannels` |
| `subscriptions` | `[{ url, name, enabled }]` |
| `remoteLists` | `{ [url]: { keys: string[], fetchedAt, error, invalid } }` |
| `dc:<videoId>` | `[1 \| 0, checkedAt]` |
| `lastPrune` | timestamp |

A missing key means its default. `settings`: `{ enabled: true, mode:
"placeholder", showBlockButton: true, keywords: <the list of §3.1>, checks:
{ channels: true, labels: true, deepCheck: true, keywords: true } }`.
`subscriptions`: the DeSlop entry of §3.1. The rest is empty. Blocking a
channel removes it from the trusted list and vice versa.

## 7. Observable contract

These names are fixed, so the black-box tests in `acceptance/` can check any
implementation.

| Where | Contract |
| --- | --- |
| Every processed card | attribute `data-antislop-card` |
| Flagged card | `data-antislop="flagged"` and a direct child `.antislop-veil` whose first `span` holds the reason, optionally followed by ` · <channel name>`. The "Hidden by Anti-Slop" heading is therefore not a `span`. The reason gets at least 100 px of width. A card revealed with Show is no longer `flagged` |
| Reason texts | `You blocked this channel`, `Channel is on the list “<name>”`, `YouTube label: made with AI`, `Matches keyword “<entry>”` |
| Buttons | class `antislop-btn`, attribute `data-antislop-action` = `show` \| `unblock` \| `trust` \| `block`. A veil whose card has a channel id offers `unblock` or `trust`, also when the id arrived after the veil was drawn |
| ⛔ button | direct child of the card with classes `antislop-btn antislop-block`; at most one per card, also after the extension was reloaded |
| Bridge output | `data-antislop-ch-for` (video id), `data-antislop-ch-id` (`UC…` or empty) |
| Mode | `data-antislop-mode` on `<html>` |
| Storage | keys and shapes of §6 |
| Popup | `popup/popup.html`; checkbox `#enabled`, correct from the moment it is in the DOM (`checked` in the HTML, corrected after reading storage); access warning `#access`, hidden when access is granted. No button, label or link is cut off, and on desktop the body stays at least 300 px wide in any viewport |
| Settings | `options/options.html`; section `#blocked` with a form holding `input[name=ref]` and `button[type=submit]`; blocked channels as `#blocked .channel-list li` containing the key |
| Background | a service worker in Chrome; after `chrome.runtime.reload()` open tabs keep working and Chrome records no extension errors |

## 8. Look and feel

Looks are the implementer's, and yours to polish. What is fixed:

- **The veil follows YouTube's light or dark theme**; only the accent colour
  `#5b4bdb` (lighter in the dark theme) is ours. It covers the whole card. In
  the sidebar and on mobile its content is one row, which wraps in narrow
  cards (PITFALLS 16).
- **Theme colours** come from YouTube's own variables: check on the live page
  which ones are defined (PITFALLS 13). In December 2026 desktop defined
  `--yt-sys-color-baseline--<name>` for `text-primary`, `text-secondary`,
  `base-background`, `outline` and `tonal-background`, switching with
  `html[dark]`, and the older `--yt-spec-*` variables were gone.
  `m.youtube.com` had no named theme variables and never set `html[dark]`:
  there, mix the veil colours from `currentColor` and tell light from dark by
  the rendered page background (the first opaque one of `ytm-app`, `body`,
  `html`).
- **⛔** sits at the top-left of the thumbnail.
- **Popup:** a fixed ~320 px wide on desktop, full width on phones
  (PITFALLS 22). The settings page is one column. Both follow the system
  theme.
- **Icon** (16, 32, 48 and 128 px PNG): a purple rounded square, sparkles
  crossed by a red "no" sign.

## 9. Security and privacy

- Network: only YouTube watch pages (same origin, for the deep check) and the
  subscribed list URLs (from the background).
- No `eval`, `new Function`, string timers or remote scripts; no `innerHTML`,
  `outerHTML` or `insertAdjacentHTML` with data. Build the DOM with
  `createElement` and `textContent`.
- Messages are accepted only from the extension's own id.
- All state stays in `storage.local`; a backup is a file the user saves.

## 10. YouTube markup

YouTube renames its elements every few months, so this spec does not list
them. **Look at the live pages before you write selectors.**

Look at search results, a watch page, a channel page (Videos and Shorts tabs)
and home, on `www.youtube.com` and on `m.youtube.com` with a phone user
agent; Playwright comes with `acceptance/`. Load each page once and study a
saved dump, because YouTube rate-limits automated traffic (ACCEPTANCE,
Level 3). Find:

- the video cards (custom elements holding a `/watch?v=`, `/shorts/` or
  `/live/` link) and how they nest (PITFALLS 8). Channel cards in search
  results are cards too, though they hold no video link: search for a
  channel name to see one;
- each card's channel: a `/@handle` or `/channel/UC…` link outside the title,
  or only the element's JS data (PITFALLS 5);
- the title, the channel name and any badge;
- the page's own channel on a watch page and on a channel page, for the
  popup;
- the theme colour variables and what marks the dark theme (§8).

True in December 2026, and likely to stay true:

- Comments, chapter rows in search results, the description's own lockups
  and the player hold video links too, and are not cards.
- In a card's data, search for a `browseEndpoint` rather than hard-coding a
  path (PITFALLS 6), and accept only `UC…` ids: the keys that hold the
  channel also point at playlists and hashtag pages.
- Cards on a channel page, and Shorts cards on desktop, carry no channel
  anywhere.
- Signed out, the home feed is empty. Signed in, it showed the lockup cards
  of the watch-page sidebar, each wrapped in a grid item.
- Signed out, desktop YouTube ignores the browser's colour scheme. The
  cookie `PREF=f6=400` on `.youtube.com` turns its dark theme on.

`fixtures/youtube/` holds test data for the unit tests: short excerpts of
real pages of that time, tracking parameters replaced with `X`. It holds no
card markup: if you cannot reach YouTube, say so in your report instead of
guessing selectors.

| File | Shows |
| --- | --- |
| `watch-page-desktop-ai.html` | Disclosure section of a desktop watch page saying "Made with AI" → `ai` |
| `watch-page-desktop-autodub.html` | The same section saying "Auto-dubbed" → `none` |
| `watch-page-mobile-ai.html` | Mobile watch page, `\x22`-escaped JSON with the AI disclosure → `ai` |
| `card-desktop-lockup-data.json` | The component data of a watch-page sidebar card that has no channel link, with `browseEndpoint.browseId` and `canonicalBaseUrl` |
| `card-mobile-data.json` | The `el.data` of a mobile card: the channel is in `shortBylineText.runs[0].navigationEndpoint.browseEndpoint` and under `channelThumbnail` |

## 11. Ideas for later

Filter the Shorts player; a bar above the player when the opened video itself
is flagged; statistics of what was hidden and by which rule.
