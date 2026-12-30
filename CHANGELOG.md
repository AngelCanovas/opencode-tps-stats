# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.5.0] — 2026-12-30

### Added

- A server component reads ChatGPT/Codex quota headers and WebSocket limit events. The GUI reads Claude Agent quota from native step metadata. Desktop shows reported 5h and weekly usage for the selected provider and session. Install the complete package for these events.

### Changed

- Removed direct Go provider-key access and the HTTP fallback. Go usage now comes solely from OpenCode Console. API-key-only installations may lose the quota display.
- Updated installation instructions, privacy notes and quota descriptions in all nine locales.

### Fixed

- Desktop initialization no longer requests the privileged HTTP service.
- Pass the active server to the panel's context lookup and allow full-period details for 5h and daily buckets across daylight saving changes.

## [1.4.3] — 2026-12-30

### Changed

- **Prompt toolbar order and stability:** the tok/s indicator is back at the start of the composer toolbar next to the selected model, followed by the subscription quota indicator. The speed slot has a fixed width so changing values no longer shift quota, and quota spacing around `·` is tighter.
- **No timeline jump with live speed:** the speed capsule is pinned out of flow in a zero-height slot, so when live tok/s appears during "Thinking" the composer dock no longer grows and the timeline no longer scrolls up.
- **Subagent context usage:** each active subagent row in the subagent pill popover now shows a context progress ring followed by the compact `used/limit` value (e.g. `723k/1M`), from the subagent session's last-step usage and model context limit; hidden when either is unavailable.
- **Subagent pill visibility and layout:** the subagent pill now appears whenever **Include subagents** is enabled and subagents are active, even when the fixed speed pill is off; in fixed-pill mode it renders beside the speed capsule in the same pinned row with its own context-aware popover, avoiding overlap.
- **Captures refreshed:** updated `assets/chat-live.gif` (tok/s first, compact quota) and `assets/subagents.gif` (speed and subagent capsules with context rings and compact context values).

## [1.4.2] — 2026-12-30

### Changed

- Removed the leading icon from model rows in **By model** (panel and interval detail dialog); interval, compaction and provider detail icons remain.
- **Pill capsule and quota styling:** the speed pill now renders a native-look capsule in the composer `before` slot so each quota window uses the same shaded normal, yellow warning (>75%) and red exhausted colors as the prompt, with `%` attached to each number, faint `·` separators, no leading `·` and a wider gap between speed and quota (`~50.0 tok/s   68% 5h · 82% 7d · 50% 30d`). Clicking opens a styled detail popover anchored to the capsule; refreshed `pill-detail.png` shows the capsule, popover and realistic seeded data.
- **Panel header context usage:** shows the context cache usage percentage (progress circle + rounded percent) and compact `used / model total` (e.g. `28% · 55k / 200k`) on the right of the header, using session last-step usage and model context limit like the Context tab; hidden while usage/limit is unavailable.

## [1.4.1] — 2026-12-30

### Fixed

- **Go quota on API-key installs:** when the host usage route has no Go meters (no Console session), read the local `opencode-go` provider key in memory and query the OpenCode Go usage endpoint; 5h/weekly/monthly percentages now appear for DeepSeek and other Go models left of tok/s. The key is never persisted or logged.
- **Duplicate interval selector removed:** the repeated Chart interval row inside the lower Panel settings is gone; the top strip and Settings → TPS Stats remain.
- **Panel tab renamed** to Token stats / Estadísticas across the nine locales, including command palette title and the pill detail link.

### Added

- **OpenCode Go 30-day quota:** the Go indicator now also shows monthly usage (`68% 5h · 82% 7d · 50% 30d`) in prompt, inline line, fixed pill and pill menu, with the same warning/danger colors and pulse thresholds.
- **Compaction count:** a **Compactions** row in Recorded history shows completed `session.compaction.ended` events, with expandable details (automatic/manual split, last compaction time/model, compaction tokens and cost). Metadata only is stored in a bounded global `compactions` store with 15s duplicate suppression and cleared by Clear history.
- **+ menu shortcut:** the panel launcher is a `session.panel` menu item with the published `tps-history.toggle` keybind, so the + menu shows `Ctrl+Alt+S` next to **Token stats**.
- **Context-style section headers:** collapsibles use a hover-highlight header without a leading chevron; model rows get leading `models` icons and provider lines get `providers` icons; interval rows use clock icons and compaction uses the archive icon.

### Changed

- **Project renamed** to **opencode-tps-stats** / **TPS Stats** in package metadata, docs, URLs and display name; internal plugin id `tps-history` is retained so existing stored settings/history stay compatible.
- **Prompt quota alignment:** quota parts use the same 12/16 typography as tok/s and center vertically on the model/toolbar line.
- **README captures simplified:** one prompt GIF plus pill detail image, one inline GIF, one smaller 900px Token stats panel image and one subagents GIF; refreshed `chat-live.gif`, `inline-chat.gif`, `pill-detail.png` and `speed-panel.png` and removed obsolete captures.
- Refreshed docs and tests (50 tests).

## [1.4.0] — 2026-12-30

### Added

- **Live tok/s below chat message:** the `Live tok/s in chat` option now moves live tok/s (and quota, when available) under the active response and clears the prompt speed; the default remains prompt-only.
- **Quota control and warning state:** a separate **Show subscription quota** toggle controls the OpenCode Go 5h/weekly indicator on the left of tok/s everywhere (prompt, inline line, fixed pill and pill menu). Above 75% used it turns yellow, exhausted/limited turns red, and crossing into warning triggers a soft pulse.
- **Chart intervals:** six selectable bucket sizes — 1min, 5min, 30min, 1h, 5h and 24h — in the top control strip above the chart and again in the bottom Panel settings (plus Settings → TPS Stats), with the latest 48 buckets, date-aware labels and date-time interval buckets.
- **Expandable detail rows:** By model shows only the concrete model name; clicking a row expands its provider line attached to the row above by an L-shaped list connector. Average by interval rows use the same connector for first/last, low/high and measured-time details; the interval dialog follows the same model/provider pattern.
- **Descriptive setting names** across all nine locales, covering live chat display, fixed pills, subagents, quota, chart style, interval, smoothing window and history clearing.

### Changed

- **Removed Minimal view:** the pinned Thinking-line selector is gone; the default prompt-only behaviour stays, and enabling live chat shows the traditional line below the message.
- **Fixed pill width:** the optional fixed-width pill includes quota on the left while keeping a subpixel width across quota percentages, speeds and locales.
- **Docs, captures and test suite:** README, AGENTS, CONTRIBUTING, SECURITY, assets notes, nine locales and screenshots/GIFs updated; tests expanded to 48.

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
- **Settings**: added **Minimal view** and **Chart** options (both in Settings → TPS Stats; Minimal view also in Panel settings, chart type in the line above the chart).
- **Chart rendering**: native chart `height` is set correctly (no overflow into following sections) and crowded x-axis labels are replaced by clean start/end hour captions.
- Test suite expanded to 37 tests, including fixed-width pill width, wrapped pill menu, minimal view and all chart modes.
- Locale catalogs updated across all nine languages; removed stale unused keys.

## [1.1.0] — 2026-12-30

### Added

- **Panel settings** section inside the Speed panel: inline chat line, composer pills, Include subagents, Live window (1/2/3 s), History window (6/12/24/48 h) and Clear history, all editable without opening Settings.
- Configurable **Live window** setting (default 2 s, options 1/2/3 s) for the rolling live estimate, available in both the Speed panel and Settings → TPS Stats.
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
- Settings page (TPS Stats) to toggle the inline line and pill, include or exclude subagents, pick the history window and clear history with a destructive confirmation dialog.
- Localization for English, Spanish, French, German, Italian, Dutch, Japanese, Simplified Chinese and Traditional Chinese, with locale-aware number formatting.
- Native Context-style design using OpenCode semantic tokens and components.
- Unit test suite (31 tests) and GitHub Actions CI workflow.
- Security policy and private vulnerability reporting guidance.

### Security

- No privileged capabilities, no network access, no dependencies, no telemetry.
- Event payloads and stored samples are validated, reconstructed from expected fields and bounded (2,000 samples, 64 active trackers, bounded subagent relationships and reasoning fragments, 100M tokens/step, 24 h max step).
- Step IDs use a short hash for non-local servers (no raw addresses persisted) and deduplicate writes from multiple windows; malformed, partial or unordered steps are discarded.
- Wildcard event subscriptions fall back to origin-scoped subscriptions when the host rejects them for remote-installed plugins.
