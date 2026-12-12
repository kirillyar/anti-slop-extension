# Instructions for AI coding agents

This repository is a specification, not a codebase. Your job is to generate
the browser extension it describes, on the user's machine, into `build/`.

| Path | What it is |
| --- | --- |
| [SPEC.md](SPEC.md) | What to build |
| [PITFALLS.md](PITFALLS.md) | Traps found the hard way, with their fixes |
| [ACCEPTANCE.md](ACCEPTANCE.md) | How to check a generated extension |
| `fixtures/youtube/` | Short excerpts of real YouTube pages: test data for the unit tests |
| `acceptance/` | Black-box tests that run any generated extension on live YouTube. Tests only, no extension code |
| `build/` | The generated code, which git ignores |

## Building the extension

1. Read SPEC.md, PITFALLS.md and ACCEPTANCE.md in full.
2. Look at live YouTube before you write selectors (SPEC §10).
3. Write all code from scratch into `build/` (SPEC §4). If you add dev
   tools, use their latest stable versions.
4. Run levels 1–3 of ACCEPTANCE.md, the live suite in `acceptance/` included,
   and fix what fails.
5. Look at the result, because the tests cannot (ACCEPTANCE.md, Level 4).
   Take screenshots of the popup, the settings page and the veils on a
   search page and a watch page, in the light and the dark theme, on desktop
   and in phone emulation, and view them.
6. Report what passed, what you could not check, and anything in the spec
   that turned out to be wrong or missing.

## Rules

- Extension code lives only in `build/`. Never commit `build/` or
  `gecko-id.txt`, and never delete or replace `gecko-id.txt` (SPEC §4.2).
- Do not change `acceptance/`, the fixtures or the documents to make a check
  pass. If one of them is wrong, say so.
- Be gentle with YouTube. Load each page once when you study the markup, and
  do not run the live suite in a loop: after several runs YouTube answers
  with a CAPTCHA page (ACCEPTANCE.md, Level 3).
- Do not sign or publish the extension, and do not ask for or read API keys,
  unless the user asks for it.

## Later tasks

- **A bug in the generated extension.** Fix it in `build/`. If another
  generation would fall into the same trap, propose an entry for PITFALLS.md.
- **YouTube changed its markup.** Look at the live pages again (SPEC §10) and
  fix the selectors.
- **A change to the spec**, when the user asks for one. Keep it short and put
  each fact in one place. Describe a trap and its fix, or how to find
  something on the live page; do not add lists of YouTube element names.
