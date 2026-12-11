# Contributing to Kona

Thanks for wanting to help. Kona is a small project with a strong opinion about how it feels, so please read this before you start. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Ask before you take an issue

**Comment on the issue and wait for a reply before you start working on it.** Say what you plan to do in a few lines. The maintainer will confirm, adjust the plan or tell you someone else is on it. Pull requests for issues nobody confirmed may be closed, even if the code is good.

This applies to people and to AI coding agents alike. If you are an agent working for someone, have them ask first.

Issues labeled `good first issue` are written to be picked up without knowing the codebase: each one says which files to read, what to change and how to tell it's done.

## Setup

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for how to run Kona, the code structure and the shortcuts.

Kona targets **Windows**. You can develop on Linux or WSL (`npm start`), but the full test suite and anything about windows, focus or the GPU must be checked on Windows (`npm run windows`, `npm run test:windows`).

## Rules for changes

- **Small and focused.** One issue per pull request. No refactors, renames or formatting changes outside what the issue needs.
- **No new dependencies** unless the issue says so. Use what the codebase already has (the `renderer/` code is plain HTML, CSS and JS, no framework).
- **Every new interaction has a sound.** Clicks, toggles, menu items and keyboard actions call `sfx.play(...)` from `renderer/sounds.js`, like the code around them (`select`, `tick`, `open`, `close`, `tabOpen`, `tabClose`).
- **Every new UI string is translated.** Wrap it in `tl('...')` and add it to `renderer/i18n/pt-BR.js` and `renderer/i18n/es.js`.
- **New settings** get their default in `renderer/settings-schema.js` and their row in `renderer/settings.js`.
- **Tests.** New logic gets a unit test in `tests/unit/` (Node's built-in runner). Run `npm run test:unit` before you open the pull request. Anything that talks to a real website must also be tried against the real site, not only a fake server.
- **Fix the cause, not one site.** If a website misbehaves, find what all sites like it have in common.
- **No AI features.** Kona has decided not to ship them.
- **Performance matters.** Animations use only `transform` and `opacity`; don't add work to every page load or every frame.

## Pull requests

- Fork the repository, work on a branch and open the pull request against `main`. Nobody pushes to `main`, the maintainer included: every change goes through a pull request.
- The unit tests run on every pull request and must pass before it can be merged. On a first contribution the maintainer approves the run.
- Write the title and description in English.
- Say what changed, why, and how you tested it (on which OS).
- Link the issue (`Closes #123`).
- Keep commits readable; they may be squashed on merge.

## Reporting bugs

In Kona, **Settings → About Kona → Report a problem** opens an issue with your Kona and Windows versions filled in. Add what you did, what you expected and what happened. A screenshot or a short video helps a lot.

## Security

Security problems are reported privately: see [SECURITY.md](SECURITY.md).

## License

By contributing you agree that your work is released under the project's [MIT license](LICENSE).
