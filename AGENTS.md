# AGENTS.md

Guidance for AI coding agents and contributors working on **TPS History**, an OpenCode Desktop GUI plugin.

## Project at a glance

- Single window-half GUI plugin for OpenCode Desktop (native Rune app, GUI contract `1.22`, target OpenCode `2.7.0+`).
- Shows live estimated `tok/s` in the chat, a fixed-width composer pill and an optional minimal inline indicator, plus a dedicated subagent composer pill and a persisted hourly throughput history panel styled like the built-in Context panel with switchable chart types.
- No server part, no TUI part, no build step, no runtime dependencies, no network access, no privileged capabilities.

## Commands

```sh
npm test                                  # Node 22+; runs the full mocked-host suite with node:test
node --test test/plugin.test.js           # same suite directly

# loading smoke test in the real desktop host (if installed on the machine)
opencode-dev --plugin-index
opencode-dev --scene streaming --at 1.4 --snap /tmp/tps-history.png
```

When a real `opencode-desktop` is available, a local plugin can be tried with:

```sh
opencode-desktop --plugin-dir "$PWD/gui"
# or copy gui/ into ~/.config/opencode/plugins/opencode-tps-history/ and reload
```

## Layout

```text
gui/plugin.toml        # manifest: id tps-history, contract 1.22, global stores samples/settings
gui/init.js            # the whole window half: events, store, slot, pills, panel, command, settings page
gui/locales/*.json     # flat catalogs: en, es, fr, de, it, nl, ja, zh, zht
test/plugin.test.js    # Node test suite with a mocked @opencode/plugin + @opencode/ui host
assets/                # screenshots and GIFs embedded in README.md
.github/workflows/ci.yml
```

## Invariants: do not break these

### Measurement

- **Live estimate**: characters from `session.text.delta` + `session.reasoning.delta`, divided by `4` chars/token, computed over a rolling window configured by `liveSeconds` (`1`, `2` or `3`, default `2`). The first window uses time since the first token/first delta. Redraws from deltas are coalesced globally to 10/s (`requestRedraw`); lifecycle events redraw immediately. A live value goes stale after `LIVE_STALE_MS` (4000 ms); expiry is re-armed on first token and deltas, and a streamed tracker is never deleted while awaiting `step.ended`.
- **History**: only fully observed steps with ordered server timestamps are recorded: `session.step.started.data.started`, and `data.eventCreated` injected by Desktop on `session.step.first-token` and `session.step.streamed`. Missing, partial or unordered timestamps are discarded; never substitute local arrival time for a missing boundary. Durations use server timestamps; the stored sample timestamp is local receipt time (`Date.now()` at `step.ended`) so clock skew does not drop samples.
- **Window choice**: match OpenCode's session-turn helper. Hidden reasoning (provider reasoning tokens greater than the sum of visible reasoning fragment lengths, tracked by ordinal in a `Map`, max 64 parts) or a burst faster than `BURST_TPS = 3000 tok/s` over the decode window charges the request window instead. Tool time is not charged. Do not reject fast steps; `BURST_TPS` is only a window-selection heuristic.
- **Aggregates**: weighted averages are `Σ tokens / Σ ms` (never an arithmetic mean of step rates). Peak ignores samples shorter than `MIN_PEAK_MS = 250`. The model breakdown uses the same interval as the hourly buckets (`hours[0].start .. last.end`) and folds models beyond the top five into `OTHER_MODELS`.
- **Hourly buckets**: fixed one-hour intervals aligned to the local hour boundary (`localHourStart`, handles fractional offsets), local date + time for windows > 24 h, UTC offset appended only when labels repeat (DST fallback).
- **Stored data**: `sanitizeSample` reconstructs only expected fields (`t`, `tps`, `model`, `tokens`, `ms`, optional `id`), validates safe-integer/bounded values and derives `tps` from `tokens/ms`. History caps at `MAX_SAMPLES = 2000`, deduplicates by step id, and uses `local:<message id>` or `s<8hex>:<message id>` (FNV-1a hash of a non-local server key; never raw addresses). `TrackedParents` is bounded to 256, family BFS to 128, family index to 512 entries prioritized for streaming descendants and their ancestors, and active trackers to 64 (evict oldest by `createdAt`).
- **Subagents**: included by default (`settings.subagents !== false`). Family = routed session plus descendants discovered from `session.created`/`session.deleted` and `Sessions.List` (with origin-scoped fallback when wildcard access is rejected). Live views sum active descendants; a dedicated `subagents` composer pill shows instantaneous speed for one subagent, token-weighted average for several, and one row per active subagent with its own speed. Turning the setting off excludes subagents from live aggregation and history; the main session still records.
- **Server isolation**: trackers are scoped by normalized server key + session id; `findLive` never falls back to another server when the active server is known. Memo versions for inline/panel include the active server key.

### UI and design

- Keep the native OpenCode Desktop look: only semantic color tokens (`text-weak`, `text-weaker`, `text-chrome`, `status-success`, `surface-1`, `bg-base`, `border-weak`, …) and `ui.*` host nodes; no hex colors, CSS injection, emojis, custom fonts or web-isms.
- Match the built-in Context panel's typography/spacing (`LINE`, `SUB`, `MICRO`, `CARD`, 0.5 pt `border-weak` dividers, right-aligned tabular values, quiet `text-faint`/`text-weaker` hints).
- Every option must be editable both in **Settings → TPS History** and in the Speed panel: general toggles/windows in the bottom **Panel settings** section, and the chart type in the selector line directly above the history chart; changes save immediately to the shared `settings` store and re-render via `changed.Fire()`.
- All user-visible strings go through `I18n.T` / `I18n.Number` / `I18n.Date` with keys present in **all nine** locale files and matching `{{placeholders}}`. `ja`, `zh` and `zht` omit `.one` plural forms and only define `.other`. Update every catalog when adding a key; the test suite enforces parity.
- **Charts**: the history chart has four modes (`bars`, `line`, `sparkline`, `volume`). Keep the selector line (title + Bars/Line/Spark/Tokens buttons) directly above the chart, then recorded history, models and hourly rows, with **Panel settings** and Clear history at the bottom. Use native `ui.chart` with both `height` and layout `h` (the widget reads `height`, default 180, which overflows the card), and pass empty labels while showing only start/end hour captions below the chart.
- **Fixed-width composer pills**: `fixedRate` must keep the speed pill a constant pixel width. It isolates glyphs with zero-width separators (`\u200b`), pads the integer with NBSP, computes the width deficit from calibrated Inter metrics (`DIGIT_W`, `BLANK_W`, `PAD_TARGET`) and appends invisible pad spaces from `PAD_SPACES` after `tok/s`. Do not replace this with proportional NBSP padding; recalibrate the constants if host font metrics change.
- **Pill detail cards**: use `renderMenu` (`pillMenu`, `subagentPillMenu`) with wrapped ui.col blocks instead of `rows`, because native composer-pill rows truncate `detail` at `max_w 120`. The main card must show the full model name and last-hour average without ellipsis.
- **Minimal view** (`settings.minimal`): hide composer pills and the normal chat footer line; the inline slot returns a clickable row pinned with `pin: { top: -29, right: 0 }` so `~tok/s` sits on the same line as OpenCode's Working/Thinking text and opens the Speed panel. It only renders while a live value exists.
- No new capabilities in `plugin.toml`, no network calls, no telemetry, no external assets, no dependencies.

### Stores

- `samples` (global): array of `{ t, tps, model, tokens, ms, id? }` capped at 2,000. Old samples without `id` are still accepted.
- `settings` (global): `{ inline: boolean, pill: boolean, windowHours: 6|12|24|48, subagents: boolean, liveSeconds: 1|2|3, minimal: boolean, chartType: bars|line|sparkline|volume }`; `getSettings()` fills defaults for missing fields, so old stored settings stay valid.
- `seen` (`Store.Memory`, ephemeral): bounded deduplication registry for step sample ids.

## Change checklist

1. Keep changes surgical and consistent with the existing CommonJS style, two-space indent and English comments.
2. Add or update deterministic tests in `test/plugin.test.js` for any behavior change, including failure paths, malformed input and memoization.
3. Run `npm test`; all tests must pass.
4. Run `opencode-dev --plugin-index` (and a headless scene smoke test when possible) to verify the real host loads the plugin with no plugin errors.
5. Update all nine `gui/locales/*.json` files, `README.md` and `CHANGELOG.md` when features or options change. Update `assets/` if the UI changed.
6. Bump the version in both `package.json` and `gui/plugin.toml` together (the suite checks they match) and add a changelog entry.
7. Commit with Conventional Commits (`feat:`, `fix:`, `docs:` …). Never commit secrets, credentials or temporary files.

## Security and privacy

- Local-only plugin: no network, no credentials, no telemetry, no privileged capabilities.
- Treat every event payload and every stored sample as untrusted input: validate types, bounds and ordering; reconstruct records instead of passing raw objects through; strip control and bidirectional formatting characters from model strings (`cleanText`).
- Persisted IDs must not contain raw server URLs or userinfo; use `serverScope`.
- Report vulnerabilities privately as described in `SECURITY.md`; do not open public issues for security defects.
