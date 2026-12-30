# AGENTS.md

Guidance for AI coding agents and contributors working on **TPS Stats**, an OpenCode Desktop GUI plugin.

## Project at a glance

- Window-half GUI and passive server plugin for OpenCode Desktop (native Rune app, GUI contract `1.22`, target OpenCode `2.7.0+`).
- Default: prompt speed shows a live estimate with a tilde, then a stable session average. The in-chat live line, fixed pills and quota display are toggles; there is no Minimal view setting.
- No TUI part, build step, runtime dependencies, privileged GUI capabilities or direct provider requests.

## Commands

```sh
npm test                                  # Node 22+; runs the full mocked-host suite with node:test
node --test test/plugin.test.js           # same suite directly

# loading smoke test in the real desktop host (if installed on the machine)
opencode-dev --plugin-index --scene streaming --size 1440x900 --at 1.4 --tree /tmp/tps-stats-tree.json
opencode-dev --scene streaming --at 1.4 --snap /tmp/tps-history.png
```

Load the checkout root through `plugins` for both components. For a GUI-only smoke test:

```sh
opencode-desktop --plugin-dir "$PWD/gui"
# or copy gui/ into ~/.config/opencode/plugins/opencode-tps-stats/ and reload
```

## Layout

```text
gui/plugin.toml        # manifest: id tps-history, contract 1.22, global stores samples/settings/averages/compactions
server/index.mjs       # response and WebSocket quota hooks, event schema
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
- **Aggregates**: weighted averages are `Σ tokens / Σ ms` (never an arithmetic mean of step rates). Peak ignores samples shorter than `MIN_PEAK_MS = 250`. The model breakdown uses the same interval as the chart buckets and folds models beyond the top five into `OTHER_MODELS`.
- **Chart buckets**: always the latest `CHART_BUCKETS = 48` buckets of the selected `interval` (`60`, `300`, `1800`, `3600`, `18000` or `86400` seconds). Sub-hour intervals align to local hour fractions, 1h/5h to local hours, 24h to local calendar days. Intervals of 1h and above include dates; repeated local times at DST fallback get UTC offsets.
- **Stored data**: `sanitizeSample` reconstructs only expected fields (`t`, `tps`, `model`, `tokens`, `ms`, optional `id`), validates safe-integer/bounded values and derives `tps` from `tokens/ms`. History caps at `MAX_SAMPLES = 2000`, deduplicates by step id, and uses `local:<message id>` or `s<8hex>:<message id>` (FNV-1a hash of a non-local server key; never raw addresses). `TrackedParents` is bounded to 256, family BFS to 128, family index to 512 entries prioritized for streaming descendants and their ancestors, and active trackers to 64 (evict oldest by `createdAt`).
- **Subagents**: included by default (`settings.subagents !== false`). Family = routed session plus descendants discovered from `session.created`/`session.deleted` and `Sessions.List` (with origin-scoped fallback when wildcard access is rejected). Live views sum active descendants; the `subagents` pill shows instantaneous speed for one subagent, token-weighted average for several, and one row per active subagent with its context ring/value and speed. It appears independently of `settings.pill`: as a host composer pill when the fixed speed pill is off, and as a custom `tps-subagent-capsule` beside the speed capsule in `tps-pill-row` when the fixed speed pill is on (host pill returns `null` there to avoid overlap). Turning the setting off excludes subagents from live aggregation and history; the main session still records.
- **Server isolation**: trackers are scoped by normalized server key + session id; `findLive` never falls back to another server when the active server is known. Memo versions for inline/panel include the active server key.

### UI and design

- Keep the native OpenCode Desktop look: only semantic color tokens (`text-weak`, `text-weaker`, `text-chrome`, `status-success`, `surface-1`, `bg-base`, `border-weak`, …) and `ui.*` host nodes; no hex colors, CSS injection, emojis, custom fonts or web-isms.
- Match the built-in Context panel's typography/spacing (`LINE`, `SUB`, `MICRO`, `CARD`, 0.5 pt `border-weak` dividers, right-aligned tabular values, quiet `text-faint`/`text-weaker` hints).
- Keep settings in Settings → TPS Stats and Speed. Chart interval and style live above the chart; interval is also in Panel settings and all other controls go there. Persist section visibility on toggle.
- All user-visible strings go through `I18n.T` / `I18n.Number` / `I18n.Date` with keys present in **all nine** locale files and matching `{{placeholders}}`. `ja`, `zh` and `zht` omit `.one` plural forms and only define `.other`. Update every catalog when adding a key; the test suite enforces parity.
- **Charts**: interval and mode controls above the always-visible `ui.canvas` plot (no duplicate interval control in Panel settings). Use normalized x coordinates for pointer selection. The interval dialog reads measured steps in [start, end). Secondary section headers use a hover-highlight row without a leading chevron; the launcher is a `session.panel` menu item with `keybind: "tps-history.toggle"` so the + menu shows Ctrl+Alt+S while the panel itself has `launcher: false`.
- **Pill capsule and popovers**: the main speed/quota capsule renders in a `composer.before` slot (the host composer pill label is single-color) wrapped in a zero-height `tps-pill-slot`; the `tps-pill-row` holds the speed capsule and, when active, the custom subagent capsule, pinned out of flow (`pin: { left: 0, bottom: 2 }`) so showing/hiding live speed never resizes the composer dock or scrolls the timeline. Keep the zero-height slot present whenever `settings.pill` is on, and use `surface-1`, `border-weak`, 16 pt radius and 32 pt height. Speed comes first, then quota separated by a 10 pt gap (no leading `·`); quota uses `quotaNodes` with `text-weaker` normal parts, `status-warning`/`status-danger` escalation and faint ` · ` separators, so percentages stay attached to `%`. Clicking toggles `pill-details` or `subagent-details` `AddPopover`s anchored to `tps-pill-capsule` / `tps-subagent-capsule`; cards use `surface-1`, radius 10 and `floating` shadow. The host subagent pill (fixed speed pill off) keeps `fixedRate` with its calibrated padding; keep `fixedRate` for that path.
- **Pill detail cards**: use wrapped `ui.col` blocks in `pillMenu` / `subagentPillMenu` instead of `rows`, because native composer-pill rows truncate `detail` at `max_w 120`. The main popover shows quota with ` · ` separators, full model name and last-hour average without ellipsis. Each active subagent row in `subagentPillMenu` adds a 14 pt context `progressCircle` and compact `used/limit` text (e.g. `723k/1M`) from `contextUsage(s.sessionID, s.serverKey)`, hidden when usage or limit is missing.
- **Inline chat line**: with `settings.inline` enabled, render live tok/s (and quota when available) as the classic line below the active message and return `null` from the prompt toolbar; the default `inline: false` keeps the prompt live/average toolbar. No Minimal view pin.
- **Quota**: render 5h/weekly/monthly parts with attached `%` (`68% 5h · 82% 7d · 50% 30d`) after tok/s in the prompt toolbar and pill capsule, and before tok/s in the inline chat line. The prompt toolbar puts tok/s in a fixed-width `tps-toolbar-speed` row (76 pt) so value changes do not move quota, and renders quota in a tight `tps-toolbar-quota` row (`gap: 3`, no spaces around `·`). The subagent composer pill is gated only by `settings.subagents`, not by `settings.pill`. Prefer the host `/api/experimental/usage/limits` for Go only. Use `rpc.tps-stats.quota` events for ChatGPT and `session.step.ended` native `claude-agent` rate-limit metadata for Claude. Scope both by server, session and provider. Display only reported windows with a future reset; discard snapshots on credential changes. Each part is `status-warning` above 75% used and `status-danger` when `limited` or 100%, with a short opacity pulse on escalation; `settings.quota: false` hides it everywhere. Keep quota out of persistent stores.
- **Compactions**: listen to `session.compaction.ended`; persist only metadata (time, reason, input+output+reasoning tokens, cost, sanitized model) in the bounded `compactions` store with 15s rolling duplicate suppression; never store compaction text or raw session ids. Show count in Recorded history with expandable details; Clear history resets it.
- **Header context usage**: read `Sessions.Get(sid, server).usage` (last step input+cacheRead+cacheWrite) and `Models.Get(provider, model).contextLimit`; show progress circle, rounded percent and compact `used / limit` at the right of the panel header, with exact values in help. Hide when usage or limit is missing; include session stamp in the panel memo version.
- **Expandable rows**: models show concrete model name only with no leading icon; provider (with `providers` icon) and interval (clock icon) details expand below with an L-shaped `ui.canvas` branch, the same pattern in the By model, Average by interval and interval dialog lists. Keep `expandedRows` transient and invalidate the panel on `detailsChanged`; header toggles use hover highlight and no leading chevron icons.
- The only server read is the native usage resource for the selected OpenCode Go workspace. No new capabilities, external assets or dependencies.

### Stores

- `samples` (global): array of `{ t, tps, model, tokens, ms, id? }` capped at 2,000. Old samples without `id` are still accepted.
- `settings` (global): inline, pill, interval (60/300/1800/3600/18000/86400 seconds), subagents, liveSeconds, quota, chartType, displayVersion and collapsed section ids. Legacy `windowHours`/`minimal` fields are ignored and old display defaults migrate.
- `compactions` (global): `{ count, auto, manual, tokens, cost, lastAt, lastModel, recent[] }` bounded to the latest 20 recent metadata entries; cleared with history.
- `averages` (global): bounded totals for 256 server/session pairs. Update only after accepting a unique completed sample. Never age totals with the chart or add descendant steps to the parent average.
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

- No direct provider requests, response body reads, credentials, telemetry, privileged GUI capabilities or changes to model traffic. Server hooks may read only allowlisted quota headers and Codex limit events.
- Treat every event payload and every stored sample as untrusted input: validate types, bounds and ordering; reconstruct records instead of passing raw objects through; strip control and bidirectional formatting characters from model strings (`cleanText`).
- Persisted IDs must not contain raw server URLs or userinfo; use `serverScope`.
- Report vulnerabilities privately as described in `SECURITY.md`; do not open public issues for security defects.
