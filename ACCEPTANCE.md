# Acceptance

A generation is accepted when the four levels pass. Run them in order, the
cheapest first. Paths assume the generated project is in `build/`.

## Level 1 — Read the code

The point of this project is code you can trust. Confirm:

- [ ] `build/extension/` has no dependencies, no bundler output, nothing
      minified or obfuscated.
- [ ] The rules of SPEC §9 hold. `grep -rn "fetch(" build/extension` shows only
      watch pages (content script) and list URLs (background); message
      listeners check `sender.id`.
- [ ] The manifest permissions are exactly those of SPEC §4.2, and the Firefox
      manifest carries the id from `gecko-id.txt`, the same on every build.
- [ ] `web-ext lint` on the Firefox build reports no errors.

## Level 2 — Unit tests

The generated project ships its own `node:test` tests for the pure logic and
runs them against `fixtures/youtube`. They cover at least:

- **Disclosure** (SPEC §5.3): the three watch-page fixtures give the verdicts
  of SPEC §10; the mobile one is still `ai` with `15447836` replaced, because
  its header says "Made with AI";
  `var ytInitialData = {}; ["howThisWasMadeSectionViewModel"]` gives `none`
  (PITFALLS 2); HTML without `ytInitialData`, and the empty string, give
  `unknown`.
- **Channel keys:** every row of the SPEC §5.1 table, plus `""`, `null` and
  `42` as non-channels. **Lists:** comments, blank lines, duplicates and
  padded spaces give the unique keys in order; a line that is not a channel,
  such as `/about/`, is counted as invalid.
- **Keywords:** the examples of SPEC §5.2, a full-width title ("ＡＩ video"
  matches `ai`), a regex entry (`/\bveo\s?3\b/` matches "Made with Veo 3")
  and an invalid one (`/([unclosed/`) that is reported and ignored.
- **Evaluation order** (SPEC §3.1): trusted beats a blocklist hit, my
  blocklist beats a subscribed list, a label beats a keyword, disabled checks
  are skipped.
- **Video ids:** `/watch?v=ID`, `/shorts/ID`, `/live/ID`, `/embed/ID` and
  `youtu.be/ID` give the 11-character id; anything else gives nothing.

## Level 3 — Live YouTube (about 3 minutes)

`acceptance/` tests any implementation through the observable contract
(SPEC §7), in desktop Chromium and in Pixel 7 emulation:

```sh
cd acceptance
npm ci
npx playwright install chromium
npm test
```

It checks that:

1. search results get veils with readable reasons, from keywords and from the
   blocklist, and the DeSlop list is downloaded;
2. watch-page sidebar cards get their channel from the bridge, ⛔ buttons and
   a deep check, and the popup opens intact;
3. ⛔, Show and Unblock work without navigating, and the settings page adds a
   channel;
4. an open tab keeps working after the extension is reloaded, and Chrome
   records no extension errors.

Screenshots land in `acceptance/test-results/`. The suite names no channel
and no video: it takes both from the results of one search and prints them.

| Variable | Sets |
| --- | --- |
| `ANTI_SLOP_EXTENSION_DIR` | the extension folder (default `build/extension`) |
| `ANTI_SLOP_TEST_SEARCH` | the search query |
| `ANTI_SLOP_TEST_VIDEO` | the watch-page video, an 11-character id: repeats a failed run on the video it printed |

Two kinds of failure are not bugs in the code:

- **Live data.** YouTube serves different layouts of the same search from run
  to run, and other sidebar cards on every load of a watch page, so a count
  that fails once and passes on the next run is live data. If it keeps
  failing while the screenshots look right, the sample search changed:
  override it.
- **Rate limits.** After several runs in a short time YouTube answers watch
  pages with an "unusual traffic" CAPTCHA page, and the run stops with a
  message that says so. Do not loop the suite; wait some minutes.

A run that keeps finding no cards, with no CAPTCHA page, is a bug: YouTube
changed its markup. Look at the live pages again (SPEC §10).

## Level 4 — Look at it (10 minutes)

Automated checks do not see colours and see little of the layout. Install
the extension in Chrome ([README.md](README.md)) and look:

- [ ] No errors on the extension card, also after reloading the extension
      with YouTube open.
- [ ] Search, a watch page and a channel page, in the light **and** the dark
      theme: veils look native and nothing overlaps YouTube's header.
- [ ] ⛔ appears on hover and hides all videos of the channel at once; Show,
      Unblock and Trust never open the video.
- [ ] The popup shows the right count and, on a watch page, the channel. Hide
      mode leaves no gaps.
- [ ] Settings: every section works; export then import round-trips.
- [ ] Firefox for Android (signed `.xpi`, see [README.md](README.md)): veils
      on `m.youtube.com` in both themes, ⛔ visible without hover, taps on our
      buttons never open the video, popup and settings usable on a phone.
