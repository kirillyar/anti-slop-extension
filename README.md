# Anti-Slop for YouTube

[![spec-as-source](https://img.shields.io/badge/spec--as--source-blueviolet)](https://github.com/topics/spec-as-source)
[![AI slop](https://img.shields.io/badge/AI_slop-blocker-red)](https://github.com/topics/ai-slop)
[![Chrome extension](https://img.shields.io/badge/Chrome-extension-4285F4?logo=googlechrome&logoColor=white)](https://github.com/topics/chrome-extension)
[![Firefox add-on](https://img.shields.io/badge/Firefox-add--on-FF7139?logo=firefoxbrowser&logoColor=white)](https://github.com/topics/firefox-extension)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

A browser extension that hides AI-generated "slop" on YouTube (desktop and
mobile web) and tells you why each video was hidden. It uses YouTube's own
"Made with AI" disclosure, community channel lists, your own one-click
blocklist and keywords.

## This repository is spec-as-source

There is **no extension code here**, not even in the history. The repository
holds a specification; an AI coding agent of your choice generates the code
from it, on your machine, into `build/`, which git ignores.

- **Trust.** You do not install a stranger's extension. Your agent writes
  about two thousand lines of plain JavaScript, and you can read them all.
- **Knowledge over code.** What matters is how to handle YouTube's quirks, not
  a particular codebase. Code is cheap to regenerate; the lessons are not.
- **Survives YouTube changes.** The spec does not list YouTube's markup. Your
  agent looks at the live pages when it generates, so a regeneration picks up
  whatever YouTube changed.

## Generate your own

Open this repository in your AI coding agent (Claude Code, Codex, Cursor, …)
and tell it:

```text
Read AGENTS.md and build the extension.
```

[AGENTS.md](AGENTS.md) holds the rest of the instructions; most agents load
it on their own. The spec fixes the behaviour and the hard-won details, not
every pixel: the result is your code, so polish what you like with your
agent.

## Install the result

**Chrome (desktop):** `chrome://extensions` → *Developer mode* → *Load
unpacked* → `build/extension`.

**Firefox for Android** installs only signed add-ons:

1. Get API keys on [addons.mozilla.org](https://addons.mozilla.org)
   (*Developer Hub → Manage API Keys*).
2. Build the Firefox flavour (`node build/scripts/build-firefox.mjs` in the
   suggested layout) and sign it as **unlisted**, which is private and free:
   `WEB_EXT_API_KEY=… WEB_EXT_API_SECRET=… npx web-ext sign --source-dir build/dist/firefox --channel unlisted`
3. Copy the `.xpi` to the phone and open it in Firefox.

The first Firefox build creates `gecko-id.txt` at the repository root. It is
your add-on's identity: keep it (git ignores it) and copy it to any other
machine you build on, or later builds will not install over the earlier one.

Move your lists between devices with *Settings → Backup*.

## Check the result

[ACCEPTANCE.md](ACCEPTANCE.md) has four levels, from reading the code to
looking at it in the browser. Your agent runs the first three, the black-box
suite in `acceptance/` on live YouTube included; the fourth needs your eyes.

## Improve the project

Change the spec, not the code. A YouTube quirk goes to
[PITFALLS.md](PITFALLS.md), a feature to [SPEC.md](SPEC.md) with a check in
[ACCEPTANCE.md](ACCEPTANCE.md). Then regenerate and run the checks.

When YouTube changes its markup, ask your agent to fix its selectors, or
regenerate. Refresh `fixtures/youtube/` when a sample no longer matches.

## Credits

Ideas come from [DeSlop](https://github.com/NikoboiNFTB/DeSlop) (whose community
channel list is the default subscription),
[YouTube-Filters](https://github.com/IvanCampos/YouTube-Filters) and
[EnAIgh](https://github.com/cevvalkoala/EnAIgh). No code was copied from them.

## License

This repository is MIT-licensed, see [LICENSE](LICENSE). The code an agent
generates from the spec belongs to whoever generates it. The excerpts of
YouTube's pages in `fixtures/youtube/` are kept only as test data. Channels
and videos that appear in them, and those the tests pick from live search
results, are just samples of live data, not a statement about them.

This project is not affiliated with, endorsed by or sponsored by YouTube or
Google. YouTube is a trademark of Google LLC.
