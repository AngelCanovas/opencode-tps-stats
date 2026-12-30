# Contributing to TPS Stats

Thanks for taking the time to improve TPS Stats. Issues and pull requests are welcome.

## Good first steps

1. Open an issue to describe a bug or proposal before large changes; small, focused fixes can go straight to a PR.
2. Fork the repository and create a branch from `main` (`feat/...`, `fix/...`, `docs/...`, `chore/...`).
3. Make the change, add tests, and run the suite before opening the PR.

## Development setup

Requirements: **Node.js 22 or newer** (tests only). There is no build step, no dependencies to install, and no bundler. OpenCode Desktop loads `gui/` directly.

```sh
git clone https://github.com/AngelCanovas/opencode-tps-stats.git
cd opencode-tps-stats
npm test
```

The suite runs with Node's built-in test runner and mocks the OpenCode GUI plugin host (`@opencode/plugin`, `@opencode/ui`, services, shared stores, version-sensitive memos, timers, dialogs and the locale service).

### Try it in OpenCode Desktop

```sh
# option A: plugin-dir for one launch (if your build supports it)
opencode-desktop --plugin-dir "$PWD/gui"

# option B: install into the plugins discovery folder
mkdir -p ~/.config/opencode/plugins/opencode-tps-stats
cp -r gui/. ~/.config/opencode/plugins/opencode-tps-stats/
```

Open **Settings → Extensions → Plugins** to approve/reload it if needed, then use a session and press `Ctrl+Alt+S` (`⌘⌥S` on macOS) or run `/speed` to toggle the Token stats panel. Restart the app after replacing a plugin folder.

### Headless smoke test

If you have the OpenCode dev desktop binary available:

```sh
opencode-dev --plugin-index
opencode-dev --scene streaming --size 1440x900 --at 1.4 --snap /tmp/tps-stats.png
```

The streaming scene should show `~tok/s` beside the prompt model. Enable **Live tok/s below chat message** to move it under the active response and clear the prompt. See `assets/README.md`.

## What to keep in mind

- **Native design only**: semantic tokens and `ui.*` host nodes, matching the built-in Context panel. No hex colors, CSS injection, custom fonts, emojis or web-style layouts.
- **English code and docs**: code, comments, commits, README, CHANGELOG and docs are in English.
- **Localization**: every user-visible string uses `I18n.T`, `I18n.Number` or `I18n.Date`. When adding a key, update all nine catalogs in `gui/locales/` with matching placeholders; `ja`, `zh` and `zht` only need `.other` plural forms. The test suite checks parity.
- **Settings**: expose options in Settings → TPS Stats and the Token stats panel under descriptive names. Keep interval and style above the chart and persist disclosure preferences in the panel.
- **Measurements and data safety**: follow the invariants in [`AGENTS.md`](AGENTS.md) — ordered server timestamps for history, rolling window for live estimates, weighted aggregates, bounded and reconstructed stored samples, hashed server scopes and no raw addresses. Add tests for malformed input and edge cases.
- **No new capabilities**: quota uses the host Go usage resource first and the in-memory provider-key fallback to the OpenCode Go usage endpoint only when host usage lacks Go meters. Avoid other network requests, telemetry, privileged capabilities and runtime dependencies; never persist or log provider keys.

## Tests and fixtures

- Add or update tests in `test/plugin.test.js`; use the existing `createHarness`, mocked `I18n`, shared stores and `t.mock.timers` rather than ad-hoc mocks.
- Tests must be deterministic and cover both the success path and the failure/edge path.
- Screenshots/GIFs in `assets/` are generated with the OpenCode Desktop renderer; demo data must be clearly documented in `assets/README.md`.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `test:`, `ci:`, `chore:` (scope optional, imperative, ≤ 72 chars).
- One logical change per commit; keep diffs focused and avoid unrelated formatting.
- PR description: what changed and why, how it was verified (tests/smoke), screenshots for UI changes, and any compatibility or migration notes.
- Update `CHANGELOG.md` under the unreleased/next section and bump both `package.json` and `gui/plugin.toml` versions together when releasing.

## Security

Please report vulnerabilities privately via GitHub's **Security → Report a vulnerability** as described in [`SECURITY.md`](SECURITY.md). Do not include secrets, tokens, private conversation content or personal data in issues, tests, screenshots or commits.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
