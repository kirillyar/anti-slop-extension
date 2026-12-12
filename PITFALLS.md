# Pitfalls

Traps that cost real debugging time. An implementation generated from
[SPEC.md](SPEC.md) must handle all of them. Each entry: **symptom**, cause,
→ what to do. Element and variable names are those of December 2026; the
traps outlive the names.

Found a new trap? Add it here with the next number. Numbers stay as they are,
because code and tests refer to them.

## YouTube data and markup

**1. Auto-dubbed videos are flagged as AI.** YouTube uses the same
`howThisWasMadeSectionViewModel` section for "Auto-dubbed" and other notes.
→ Never flag on the section name; look inside it (SPEC §5.3). Fixture:
`watch-page-desktop-autodub.html`.

**2. Every video looks disclosed.** The section name also sits in a list of
renderer names on every watch page. → Match the object start
(`howThisWasMadeSectionViewModel":{`, or its escaped form) and read only a
bounded window after it, cut at `"rendererContext"`.

**3. Detection fails on mobile.** `m.youtube.com` embeds its data as a JS
string with `\x22`, `\x7b` and `\/` escapes. → Accept both forms of the marker
and unescape `\xNN`, `\uNNNN` and `\/` before reading. Fixture:
`watch-page-mobile-ai.html`.

**4. The deep check says "none" for everything in the EU.** A request without
cookies gets the consent page. → HTML without `ytInitialData` means
"unknown", never "none"; SPEC §5.3 says when to retry.

**5. Sidebar and home cards have no channel: no ⛔, and lists never match.**
`yt-lockup-view-model` shows the channel as plain text; the data is in the
component's JS properties, which the isolated world cannot see. → A small
MAIN-world script reads `el.rawProps.data()` first (on lockups `el.data`
exists but is a Symbol, so `el.data ?? …` finds nothing), then `el.data`, then
`el.__data.data`, and copies the channel id, URL and name into
`data-antislop-ch-*` attributes. Run it on every card type: mobile cards have
a handle link but keep the channel id only in `el.data`. Fixtures:
`card-desktop-lockup-data.json`, `card-mobile-data.json`.

**6. The wrong channel gets blocked.** Titles and descriptions link to other
channels ("ft. @someone"). → Take channel links, and `browseEndpoint` in the
bridge, only from avatar, byline and metadata rows.

**7. A channel search result shows its whole text as the channel name.** One
link wraps the card. → Prefer dedicated name elements; use link text only when
it is short (≤ 80 characters).

**8. Cards are processed twice and veils stack up.** Card elements nest:
`ytd-rich-item-renderer` holds a `yt-lockup-view-model`, and
`ytm-shorts-lockup-view-model-v2` holds a `ytm-shorts-lockup-view-model`
(desktop pages use these `ytm-` elements). → Process only the outermost
match.

**9. A revealed video turns into another one; veils vanish.** YouTube
recycles card elements for other videos and re-renders their children.
→ The video id is part of the card's signature and of a "Show" reveal
(SPEC §5.4). Render again when our elements are missing, even if the data
did not change.

## Content script

**10. Clicking ⛔ or "Show" opens the video.** Our buttons sit inside
YouTube's link, whose handlers react to pointer, mouse and touch events.
→ One capture-phase listener on `window` for click, mouse, pointer and touch
events that stops propagation for our buttons.

**11. Buttons do nothing on phones.** `preventDefault()` on `touchstart` or
`touchend` cancels the synthetic click. → Stop propagation for all those
events, but call `preventDefault()` only on `click`.

**12. The veil covers YouTube's sticky header on mobile.**
→ `position: relative; isolation: isolate` on the card keeps our z-index
inside it.

**13. Veils have the wrong theme.** `<html>` carries `darker-dark-theme` in
both themes, so it says nothing, and a veil built on variables that no
longer exist always shows its fallback colours. → The colour sources of
SPEC §8, checked on the live page of each host.

**14. A card whose check failed is never checked again.** → Remember which
cards are visible; when a retry is due and the card is still, or again,
visible, queue it.

**15. "Extension context invalidated" after the extension is reloaded or
updated.** The old content script keeps running in open tabs while every
extension API call throws, and Chrome does not inject the new version there.
→ Detect it (`chrome.runtime.id` is undefined, or reading it throws) and
retire quietly: disconnect observers, clear timers, remove listeners, stop
swallowing clicks. On install and update the background injects the content
scripts and CSS into open YouTube tabs with `chrome.scripting`; Firefox does
that itself. Guard both scripts against running twice in one world. A card
must never get a second veil or ⛔: the retiring copy removes its elements, or
the new one removes leftovers before its first scan.

**16. The reason is cut to a few characters on narrow cards.** A one-row veil
(text left, buttons right) in a Shorts tile of a two-column grid leaves the
text a few dozen pixels. → Let the row wrap, so the buttons go under the text.

## Extension pages and manifests

**17. Chrome: "'background.scripts' requires manifest version of 2 or
lower".** One manifest cannot hold both `service_worker` and `scripts`, and
Firefox has no extension service workers. → The source manifest is Chrome's; a
script writes the Firefox one (SPEC §4.2).

**18. An element with `hidden` stays visible.** A class with `display: grid`
or `flex` overrides the attribute. → `[hidden] { display: none !important; }`
in the shared stylesheet.

**19. The settings page font is tiny in Chrome.** Chrome gives `options_ui`
pages a 75% base font size. → Set the font size on `body`.

**20. "Allow" buttons do nothing.** `permissions.request()` needs a user
gesture, and any `await` before it loses the gesture. → Call it first thing in
the click or submit handler. If access is still missing afterwards, say where
to allow it (Chrome: "Site access" in the extension's details).

**21. Quick clicks lose data.** Concurrent read-modify-write of one storage
key. → Serialize writes through a promise chain. The chain covers one context
only, so also write back just the keys an update changed; otherwise a list
refresh in the background overwrites a block made in a tab a moment earlier.

**22. The popup is narrower than designed and cuts its controls off.** A rule
such as `@media (max-width: 400px) { body { width: auto } }`, meant for
phones. A desktop popup's viewport is sized by the popup's own content, so a
width query always matches and the popup collapses; opening `popup.html` in a
wide tab hides the bug. → A fixed body width on desktop; recognise phones by
`(hover: none) and (pointer: coarse)`, never by width; `flex: none` on the
mode switch.
