# TPS Stats — token speed and usage stats for OpenCode Desktop

[![CI](https://github.com/AngelCanovas/opencode-tps-stats/actions/workflows/ci.yml/badge.svg)](https://github.com/AngelCanovas/opencode-tps-stats/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode Desktop 2.7+](https://img.shields.io/badge/OpenCode%20Desktop-2.7%2B-111111)](https://opencode.ai)
[![GUI contract 1.22](https://img.shields.io/badge/GUI%20contract-1.22-informational)](https://opencode.ai/docs/build/plugins/gui)
[![Languages: 9](https://img.shields.io/badge/languages-9-2ea44f)](gui/locales)

An [OpenCode Desktop](https://opencode.ai) plugin that shows **tokens per second (`tok/s`)** while the model streams and keeps an **hourly throughput history** across sessions and models, so you can spot provider or model slowdowns at certain times of day.

The interface follows the app's own design language: semantic tokens, native components, keyboard shortcut, command palette entry, slash command and a settings page, with the same compact ledger style as the built-in **Context** panel.

## Features

- **Prompt speed** — beside the model, `~42.3 tok/s` is a rolling live estimate while the model streams; during tool calls and idle time the tilde disappears and the value returns to the weighted average of completed steps in this conversation. Before the first measurement the idle value is hidden. Its toolbar slot has a fixed width so changing values never move the quota indicator on the same line. Click it to open the stats panel.
- **Subscription quota (OpenCode Go)** — with **Show subscription quota** enabled and a Go model selected, the prompt toolbar shows the tok/s indicator first next to the selected model, followed by quota (`68% 5h · 82% 7d · 50% 30d`) with tight spacing around the `·` separators; the inline chat line keeps quota before live tok/s and the pill capsule shows speed then quota. Each window is yellow above 75% used and red when exhausted (`limited` or 100%); crossing into warning triggers a soft blink. The host usage route is tried first; for API-key OpenCode Go installs without a Console session, the plugin reads the local provider key in memory and queries the OpenCode Go usage endpoint as a fallback. Other providers, missing responses and expired windows leave quota hidden. The same indicator appears in the chat line and pill.
- **Optional live tok/s below the chat message** — enable **Live tok/s below chat message** to move the live estimate (with quota on its left and the active subagent count) under the active response and clear the prompt speed. The default remains the prompt display; there is no separate Minimal view toggle.
- **Optional speed pill above prompt** — enable **Fixed speed pill above prompt** in Panel settings to replace the prompt speed area with the live/last-hour pill. The pill shows speed first and then quota, using the same shaded normal quota, yellow warning (>75%) and red exhausted colors as the prompt, with faint `·` separators, percentages attached to `%`, no leading `·`, and a wider gap between speed and quota; the capsule is pinned out of flow in a zero-height slot so showing it does not shift the timeline; clicking opens the wrapped detail popover with quota, full model name, last-hour average, peak step and the panel shortcut, plus a separate active subagent pill.
- **Token stats panel** — native side panel (also available in narrow windows), chart-first like the Context panel; its header shows context cache usage (`percent` + compact `used / model total`) when the session has usage and the model exposes a context limit:
  - **Bars**, **Line**, **Candles**, **Spark** and **Tokens**. Each candle covers one interval: the body runs from first to last step speed and the wick from lowest to highest. The gold line is the token-weighted three-point rate over consecutive populated intervals; gaps mean no measurements.
  - **1min / 5min / 30min / 1h / 5h / 24h** interval presets in the top strip above the chart (and Settings → TPS Stats). The chart shows the latest 48 intervals of the selected size, aligned to local time, with weighted average or token total and percentage change between first and last populated intervals. Hover for a crosshair, click an interval for a statistics dialog (weighted average, median, P95, extremes, tokens, measured time and models), or use **Details** for the period.
  - **Recorded history**, **By model**, **Average by interval** and **Panel settings** fold independently and remember their state; headers follow the Context tab style (hover highlight, no leading chevron). The chart and interval controls stay visible. **Recorded history** includes a **Compactions** count with expandable details (automatic/manual split, last compaction time and model, compaction tokens and cost); completed `session.compaction.ended` events are recorded with duplicate suppression and capped recent history. **By model** shows only the concrete model name; clicking a row expands its provider line (with providers icon) tied to the row above by an L-shaped list connector. **Average by interval** rows use clock icons and the same connector for range and measured-time details; the hour dialog follows it for model providers. Clear history requires confirmation and resets samples, session averages and compaction totals.
- **Tab shortcut in the + menu:** the launcher entry is a `session.panel` menu item that shows the published `Ctrl+Alt+S` command shortcut next to **Token stats** while keeping the same panel and shortcut action.
- **History across sessions and servers** — per-step samples persist in OpenCode's global plugin store (up to 2,000 recent steps), surviving restarts, new sessions and server switches. Duplicate events from multiple windows are deduplicated.
- **Subagents included by default** — live estimates and global history include descendant sessions. The prompt average counts only steps of the selected conversation. The subagent pill appears whenever subagents are active and **Include subagents** is enabled, independent of the fixed speed pill setting; click it for individual speeds, and each row also shows its context progress ring and compact `used/limit` value (e.g. `723k/1M`) when the session exposes usage and the model exposes a context limit.
- **Keyboard and commands** — `Ctrl+Alt+S` (`⌘⌥S` on macOS) toggles the panel, `/speed` toggles it from the prompt and **Toggle Token stats panel** is in the command palette; the shortcut is also shown beside **Token stats** in the + menu.
- **Configuration** — descriptive settings for **Live tok/s below chat message**, **Fixed speed pill above prompt**, **Include subagents in speed**, **Show subscription quota**, **Chart interval**, **Instant speed smoothing**, **Chart style** and **Clear stored speed history**, available in **Settings → TPS Stats** and the Token stats panel; changes save immediately.
- **9 interface languages** — English, Spanish, French, German, Italian, Dutch, Japanese, Simplified Chinese and Traditional Chinese, following the app's locale and number formatting.
- **No extra dependencies** — host UI components and locale catalogs. No telemetry; the only external request is the OpenCode Go usage fallback when the host usage route lacks Go meters, using the local provider key in memory only.

## Screenshots and demo

### Live token speed in the chat

![Prompt tok/s first next to the selected model followed by compact colored Go quota, updating while dynamic assistant messages stream](assets/chat-live.gif)

![Fixed pill detail with wrapped full model name, subscription quota and last-hour average](assets/pill-detail.png)

### Inline chat speed and quota

![Live tok/s and colored quota line updating below Thinking](assets/inline-chat.gif)

### Token stats panel and in-panel settings

![Token stats panel with interval selector, speed chart, compaction count, model/provider details and panel settings](assets/speed-panel.png)

### Subagents

![Speed pill and subagent pill with the detail popover showing per-subagent context rings, compact context values and speeds](assets/subagents.gif)

Captures are rendered with OpenCode Desktop. Demo screenshots inject synthetic history, quota values or active subagents and label that in [assets/README.md](assets/README.md).

## Requirements

- **OpenCode Desktop 2.7.0 or later** (the native Rune desktop app, GUI plugin contract `1.22`).
- Linux, macOS or Windows.

The old Electron desktop (< 2.6) and the terminal TUI are not supported.

## Installation

### From GitHub (recommended)

```sh
opencode plugin add github:AngelCanovas/opencode-tps-stats
```

Restart OpenCode Desktop if it was already open. OpenCode asks you to approve the plugin on first run and again after each update; it requests no privileged capabilities (`process`, `network`, `workspace-write`, `server-write`, etc.). You can enable or reload it under **Settings → Extensions → Plugins**.

### Manual (local folder)

```sh
git clone https://github.com/AngelCanovas/opencode-tps-stats.git
mkdir -p ~/.config/opencode/plugins/opencode-tps-stats
cp -r opencode-tps-stats/gui/. ~/.config/opencode/plugins/opencode-tps-stats/
```

OpenCode Desktop discovers GUI plugins in `~/.config/opencode/plugins`. Reload or restart the app.

### Uninstall

```sh
opencode plugin remove github:AngelCanovas/opencode-tps-stats
```

For a manual install, delete `~/.config/opencode/plugins/opencode-tps-stats`. Use **Clear history** in the Token stats panel before removing it to delete stored samples, session averages and compaction counts.

## Usage

1. Send a prompt in any session.
2. Watch the prompt beside the selected model: `~42 tok/s` during generation. Enable **Live tok/s below chat message** to show the live value (with quota on its left) under the active response and hide the prompt speed.
3. When a step completes, the prompt falls back to the weighted session average without `~`; idle time, other conversations and chart changes do not alter it.
4. Open **Token stats** from the indicator, `/speed`, the command palette or `Ctrl+Alt+S` (`⌘⌥S` on macOS); the + menu entry for **Token stats** also shows the shortcut. Pick an interval in the top strip, switch chart style, fold sections, click a model, interval or compaction row for details, or click the chart for an interval dialog.
5. Tune the named settings in **Settings → TPS Stats** or the panel; enabling **Fixed speed pill above prompt** swaps the prompt toolbar for the pill capsule with colored quota and subagents.

## How the numbers are measured

### Live estimate (while streaming)

- Counts characters from `session.text.delta` and `session.reasoning.delta` and divides by `4` characters per token.
- The instantaneous rate uses a sliding window selected by **Live window** (1, 2 or 3 seconds; default 2 s). The first window uses the time since the first token, or the first delta if the token event is missed, so slowdowns and speedups show up within seconds instead of being averaged over the whole step.
- **Include subagents** adds active descendants to the live reading. The subagent pill appears independently of the fixed speed pill setting and uses a token-weighted average across active descendants.
- Delta-driven redraws are coalesced across sessions to at most 10 per second; lifecycle events (start, stream end, expiry, settings) redraw immediately. A live value goes stale after 4 seconds without activity, and the expiry timer is re-armed by the first token and every delta.
- Always prefixed with `~` and described as an estimate in tooltips — it is not a model-specific tokenizer, and hidden reasoning or tool arguments cannot be estimated from visible text.

### Exact step rate (history)

- The provider reports token counts, not throughput. The rate is calculated as `(output + reasoning) tokens / active window` from the provider's reported `output + reasoning` counts in `session.step.ended`.
- Uses the server timestamps that OpenCode Desktop injects as `eventCreated` on `session.step.first-token` and `session.step.streamed`, plus `started` from `session.step.started`. Only fully observed steps with ordered timestamps are recorded; partial data from a mid-stream reload, a failed step or a missing boundary is never invented. Durations use the server timestamps; the stored sample timestamp is local receipt time, so server clock skew does not drop valid samples.
- Charges the **decode window** (first token → stream end) or the **request window** (request start → stream end) using the same rules as OpenCode's own session-turn helper: hidden reasoning (comparing the provider's reasoning tokens with the sum of visible reasoning fragment lengths by ordinal) or a burst faster than `3000 tok/s` cannot have been decoded in the first-token window, so the request window is used instead. Tool execution time is not charged.
- Aggregates are weighted: averages are `Σ tokens / Σ measured window`, not an arithmetic mean of per-step rates. Peak steps ignore samples shorter than `250 ms`. Rapid steps are kept even above `3000 tok/s`; that figure is only the decode-versus-request heuristic.
- Stored samples are reconstructed from expected fields only on read, validated (bounded timestamps, safe-integer counts, positive durations, derived `tok/s`, bounded and sanitized model names) and capped at 2,000 entries with step-ID deduplication. `local:<message id>` identifies local-server steps; other servers use `s<8 hex>:<message id>`, a short hash of the server key rather than its address.
- The chart shows the latest 48 buckets of the selected interval (1min/5min/30min/1h/5h/24h) aligned to local boundaries. Intervals of 1h and above include dates. Repeated local times at daylight-saving transitions add UTC offsets.
- Session totals use a separate local store for the last 256 conversations with measured steps, keyed by hashed server and session identifiers. Older releases did not record session membership, so their samples remain in global history only. Clearing history resets samples, session totals and compaction history.
- Compactions are counted from `session.compaction.ended` events. Only metadata is stored (time, reason, token counts, cost and sanitized model name; never the compaction text or raw session ids) in a bounded global store with rolling duplicates suppressed for 15 seconds; the last 20 records are kept for dedup/detail context while totals persist.

### Limits

- The live value is an estimate; only the provider's end-of-step token counts are authoritative.
- History aggregates across sessions and models; use the **By model** breakdown (top five concrete model names plus **Other models**) and the chart interval to avoid confusing a model mix change with provider degradation. It covers the latest 48 chart intervals and at most the most recent 2,000 recorded steps.
- Steps that were already streaming when the plugin loaded or reconnected are not recorded.
- Descendant subagents are included by default (live speed, active count and history). Turning **Include subagents** off restricts live speed to the routed session and stops recording subagent steps; the main session keeps recording.

## Privacy and security

- **Quota data**: for OpenCode Go, the plugin first uses `Server.Resource` to read `/api/experimental/usage/limits` from the connected OpenCode server for the selected workspace. If that response has no Go meters (API-key installations with no Console session), it reads the provider key from the local server's `/api/provider/opencode-go` response in memory only and calls `https://opencode.ai/zen/go/v1/usage` through the host's `Http.FetchAsync` with a 10 second timeout. Only valid, unexpired percentages are displayed; the key and response are never persisted, logged or sent anywhere else, quota is cached in memory per minute, and colors/pulse reflect only the reported usage.
- **No privileged capabilities**: the GUI manifest declares none of OpenCode's privileged capabilities.
- **Minimal surface**: no dependencies, no build step, no dynamic code evaluation, no HTML/CSS injection; all rendering uses the host's typed `ui.*` nodes and semantic tokens.
- **Defensive input handling**: event payloads and stored samples are validated, reconstructed from expected fields and bounded; active trackers are capped at 64 per window, history at 2,000 samples, subagent relationship bookkeeping is bounded, and model strings are stripped of control and bidirectional formatting characters and truncated. Persisted step IDs never contain raw server addresses (non-local servers use a short hash).
- **Easy to remove**: see [Uninstall](#uninstall). History can be cleared from the panel or settings page.

Found a security issue? See [SECURITY.md](SECURITY.md) for private reporting.

## Compatibility

| Component | Version |
| --- | --- |
| OpenCode Desktop | 2.7.0+ (native Rune app) |
| GUI plugin contract | 1.22 |
| Event API | OpenCode v2 session events (`session.step.*`, `session.text.delta`, `session.reasoning.delta`, `session.reasoning.ended`, `session.created`, `session.deleted`) |
| Runtime | Host-provided JavaScript runtime (no Node APIs) |
| Languages | `en`, `es`, `fr`, `de`, `it`, `nl`, `ja`, `zh`, `zht` |

## Prior art and alternatives

Token-speed plugins for OpenCode already exist; this project does not claim to be the first live TPS meter. The built-in desktop app also shows a settled per-response `tok/s` in its reply footer. This plugin focuses on **persisted hourly throughput history** with a per-model breakdown in a native, Context-style panel, alongside a compact live indicator.

Other projects worth a look:

- [`dhelgerson/opencode-tps-meter`](https://github.com/dhelgerson/opencode-tps-meter) — Desktop header badge and TUI footer, with per-session character/token calibration.
- [`Kxrbx/opencode-token-speed-counter`](https://github.com/Kxrbx/opencode-token-speed-counter) — Desktop composer pill with live and final values.
- [`blinkspark/opencode-tps-plugin`](https://github.com/blinkspark/opencode-tps-plugin) — Desktop session header and TUI with per-model breakdowns.
- [`babico/opencode-tps`](https://github.com/babico/opencode-tps) — TUI and Desktop pill with TPS, session average and TTFT.
- [`M-BSquared/OverAllTokenSpeed`](https://github.com/M-BSquared/OverAllTokenSpeed) — Desktop composer pill with a live graph and per-model/session breakdowns.
- [`ChiR24/opencode-tps-meter`](https://github.com/ChiR24/opencode-tps-meter) — Terminal and Desktop meter with a per-model dashboard.
- [`@rizal72/oc-tps-meter`](https://github.com/rizal72/opencode-plugins) — Desktop gauge and per-step bar chart for the current session.

## Development

No build step is required; the desktop app loads the folder directly. Node 22+ is only needed for the tests.

```sh
npm test
```

The test suite mocks the OpenCode GUI plugin host (`@opencode/plugin`, `@opencode/ui`, services, shared stores, version-sensitive memos, dialogs and the locale service) and covers:

- manifest/package/locale consistency and placeholder parity across all nine catalogs;
- slot, pill, panel, command, keyboard shortcut, slash command and settings page registration;
- locale switching, title re-registration and locale number formatting;
- live estimates, rolling-window slowdown detection, redraw coalescing, slow first tokens, re-armed stale expiry, resumed streaming and fallback;
- exact step rates with hidden-reasoning, multipart-reasoning and burst fallbacks, ordered server timestamps, and dropping partial steps;
- weighted interval/model aggregates, last-hour filters, peak threshold, 2,000-entry cap with oldest trimming and the six-model **Other** row;
- duplicate delivery across two windows sharing real stores, server isolation, wildcard-subscription fallback (including existing remote descendants without `session.created`), active-server memo invalidation, tracker eviction with a valid evicted step and stored-data sanitization;
- subagent live aggregation, subagent pill (single instantaneous, multiple weighted average, per-subagent rows), family discovery, large-family streaming priority and the **Include subagents** setting;
- prompt toolbar ordering with tok/s first and quota after; subagent rows with context progress ring and compact `used/limit`; pill capsule with prompt-style quota colors, faint `·` separators, no leading separator and a wider speed gap; speed formatting across locales; wrapped detail popover showing quota, the full model name and last-hour average;
- inline chat line with quota cleared from prompt, optional pills, session isolation across servers, idle stability, reload and history clearing;
- canvas chart modes, candle statistics, six chart intervals (1min–24h), pointer interaction, period dialog, quota colors/pulse/toggle and persistent hover-header sections with no leading chevrons;
- OpenCode Go provider-key fallback with host usage signed out, key never persisted; compaction counts/details, duplicate suppression and history reset;
- model rows have no leading icon; provider/interval details expand with L-shaped connectors and icons; + menu launcher exposes the published toggle shortcut;
- settings page and in-panel controls (live chat, pills, subagents, quota, live smoothing, chart style, interval), destructive confirmation for history clearing, corrupt stores, malformed events, DST hour disambiguation, date labels and fractional-offset time zones;
- contribution withdrawal and timer disposal.

Try a local copy in the real app:

```sh
opencode-desktop --plugin-dir "$PWD/gui"
# or copy gui/ into ~/.config/opencode/plugins/opencode-tps-stats/ and reload
```

### Project layout

```text
gui/
  plugin.toml        # GUI plugin manifest (display name TPS Stats; internal id tps-history kept for stored-data compatibility)
  init.js            # Window half: events, store, slots, pill capsule/popover, panel, command, settings page
  locales/           # en, es, fr, de, it, nl, ja, zh, zht
test/
  plugin.test.js
assets/
  chat-live.gif / pill-detail.png
  inline-chat.gif
  speed-panel.png
  subagents.gif
  README.md
.github/workflows/ci.yml
AGENTS.md
CONTRIBUTING.md
SECURITY.md
CHANGELOG.md
```

## License

[MIT](LICENSE) © Angel C. ([AngelCanovas](https://github.com/AngelCanovas))
