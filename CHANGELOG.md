# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.3.0] — 2026-12-30

### Added

- **Prompt speed:** shows the live estimate with `~` during generation and the weighted session average without `~` between steps. The optional chat indicator beside **Thinking** is off by default, configurable from Settings and the panel, and aligned to Thinking's baseline.
- **OpenCode Go quota:** shows valid, unexpired 5-hour and weekly usage percentages next to the prompt speed when a Go model is selected.
- **Interactive Speed chart:** hourly candles with open/close and low/high ranges, three-hour moving average, crosshair inspection, range presets (3/6/12/24/48 h), token volume and a click-through dialog with weighted average, median, P95, extremes, tokens, measured time and per-model breakdown.
- **Collapsible sections:** Recorded history, By model, Hourly average and Panel settings fold independently and remember their state; the primary chart stays visible.
- **Session totals store** independent of the rotating global history, cleared by Clear history.

### Changed

- Composer pills remain available as an opt-in classic display, hidden by default.
- Chart modes now include Candles alongside Bars, Line, Spark and Tokens; chart rendering uses native canvas shapes and a one-pass hourly grouping.
- Updated all nine locale catalogs, screenshots, GIFs, README, AGENTS, CONTRIBUTING and SECURITY. Test suite expanded to 44 tests.

## [1.2.0] — 2026-12-30

### Added

- **Minimal view** setting: shows only a clickable `~tok/s` pinned to the right of OpenCode's `Working`/`Thinking` line (no extra row), hides the chat footer line and composer pills, and opens the Speed panel on click.
- **Chart type selector above the speed chart** (inspired by `M-BSquared/OverAllTokenSpeed`): **Bars** (hourly average), **Line** (trend), **Spark** (sparkline) and **Tokens** (hourly token volume), with a title and range labels around the chart.
- **Wrapped pill detail card** with `renderMenu`: full model name and last-hour average (plus step count) wrap without ellipsis or clipping, replacing the host's truncated detail rows.
- New screenshots `assets/minimal-view.png` and `assets/pill-detail.png`, plus refreshed chat, panel and subagent PNG/GIF captures.

### Changed

- **Speed panel layout**: the history chart and its chart-type line are now first; recorded history, per-model breakdown and hourly rows follow; **Panel settings** (including **Clear history**) sit at the bottom.
- **Fixed-width composer pills**: speed labels isolate digits with zero-width separators and append calibrated invisible padding, keeping the pill at a constant pixel width while values and locales change.
- **Settings**: added **Minimal view** and **Chart** options (both in Settings → TPS History; Minimal view also in Panel settings, chart type in the line above the chart).
- **Chart rendering**: native chart `height` is set correctly (no overflow into following sections) and crowded x-axis labels are replaced by clean start/end hour captions.
- Test suite expanded to 37 tests, including fixed-width pill width, wrapped pill menu, minimal view and all chart modes.
- Locale catalogs updated across all nine languages; removed stale unused keys.

## [1.1.0] — 2026-12-30

### Added

- **Panel settings** section inside the Speed panel: inline chat line, composer pills, Include subagents, Live window (1/2/3 s), History window (6/12/24/48 h) and Clear history, all editable without opening Settings.
- Configurable **Live window** setting (default 2 s, options 1/2/3 s) for the rolling live estimate, available in both the Speed panel and Settings → TPS History.
- Screenshots and GIFs rendered by OpenCode Desktop (chat, panel, subagents) in `assets/`, with `assets/README.md` capture notes and demo-data disclosure.
- `AGENTS.md` (architecture, invariants and change checklist for AI agents/contributors) and `CONTRIBUTING.md`.

### Changed

- Composer pill option labels/descriptions now refer to composer pills (overall speed and subagent pills) across all nine locales.
- Test suite expanded to 32 tests, including in-panel settings and configurable live window coverage.

## [1.0.0] — 2026-12-30

### Added

- Live estimated `tok/s` line under the active assistant turn while the model streams, computed over a rolling two-second window so slowdowns show up immediately.
- Composer pill with live estimate, last-hour weighted average, model, peak step and a shortcut to the Speed panel.
- Speed panel with recent history summary, per-model breakdown, configurable 6/12/24/48-hour bar strip and weighted hourly table, plus a confirmation-protected Clear history action.
- Persistent per-step history (local receipt timestamp, derived `tok/s`, model, tokens, duration, hashed step id) in OpenCode's global plugin store, capped at 2,000 entries with deduplication across windows.
- Subagent support by default: a dedicated composer pill shows one subagent's instantaneous speed or the token-weighted average across several, with a per-subagent detail list; live speed, active-subagent count and history include the routed session's descendant subagents, with an **Include subagents** setting to disable it.
- Keyboard shortcut `mod+alt+s`, `/speed` slash command (toggles the panel), command palette entry and narrow-window support.
- Settings page (TPS History) to toggle the inline line and pill, include or exclude subagents, pick the history window and clear history with a destructive confirmation dialog.
- Localization for English, Spanish, French, German, Italian, Dutch, Japanese, Simplified Chinese and Traditional Chinese, with locale-aware number formatting.
- Native Context-style design using OpenCode semantic tokens and components.
- Unit test suite (31 tests) and GitHub Actions CI workflow.
- Security policy and private vulnerability reporting guidance.

### Security

- No privileged capabilities, no network access, no dependencies, no telemetry.
- Event payloads and stored samples are validated, reconstructed from expected fields and bounded (2,000 samples, 64 active trackers, bounded subagent relationships and reasoning fragments, 100M tokens/step, 24 h max step).
- Step IDs use a short hash for non-local servers (no raw addresses persisted) and deduplicate writes from multiple windows; malformed, partial or unordered steps are discarded.
- Wildcard event subscriptions fall back to origin-scoped subscriptions when the host rejects them for remote-installed plugins.
