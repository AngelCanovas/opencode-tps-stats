# TPS History — token speed for OpenCode Desktop

[![CI](https://github.com/AngelCanovas/opencode-tps-history/actions/workflows/ci.yml/badge.svg)](https://github.com/AngelCanovas/opencode-tps-history/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode Desktop 2.7+](https://img.shields.io/badge/OpenCode%20Desktop-2.7%2B-111111)](https://opencode.ai)
[![GUI contract 1.22](https://img.shields.io/badge/GUI%20contract-1.22-informational)](https://opencode.ai/docs/build/plugins/gui)
[![Languages: 9](https://img.shields.io/badge/languages-9-2ea44f)](gui/locales)

An [OpenCode Desktop](https://opencode.ai) plugin that shows **tokens per second (`tok/s`)** while the model streams and keeps an **hourly throughput history** across sessions and models, so you can spot provider or model slowdowns at certain times of day.

The interface follows the app's own design language: semantic tokens, native components, keyboard shortcut, command palette entry, slash command and a settings page, with the same compact ledger style as the built-in **Context** panel.

## Features

- **Prompt speed** — beside the model, `~42.3 tok/s` means a rolling live estimate. During tool calls and idle time the tilde disappears and the value returns to the weighted average of completed steps in this conversation. Before the first measurement the idle value is hidden. Click to open Speed.
- **Optional chat indicator** — enable **Live tok/s in chat** for a second reading beside **Thinking/Working**. Turn off **Minimal view** to put it on a separate line with the active subagent count.
- **OpenCode Go quota** — with Go selected, `5h 26% · 7d 64%` before the speed shows the percentage **used** in each window. Desktop’s [usage API](https://github.com/anomalyco/opencode/blob/dev/packages/schema/src/usage-limits.ts) exposes these windows for Go. Other subscriptions, missing responses and expired windows leave the quota hidden.
- **Optional composer pills** — enable **Composer pills** in Panel settings to replace the toolbar indicators with the classic fixed-width live/last-hour pill and active subagent pill. Click for the full model name, last-hour average, peak step and panel shortcut.
- **Speed panel** — native side panel (also available in narrow windows) built chart-first like the Context panel:
  - **Bars**, **Line**, **Candles**, **Spark** and **Tokens**. Each candle covers an hour: the body runs from first to last step speed, the wick from lowest to highest. The gold line shows the token-weighted three-hour rate over consecutive populated hours. Gaps represent missing measurements;
  - **3 / 6 / 12 / 24 / 48 h** presets, weighted average or token volume, and percentage change between first and last populated hours (including the current partial hour). Hover to inspect, click an hour for statistics, or use **Details** for the selected period. Median and P95 describe individual step speeds. Measured time sums step durations, including overlapping sessions;
  - **Recorded history**, **By model**, **Hourly average** and **Panel settings** each fold independently. The panel remembers the layout. The chart and range controls stay visible. Clear history requires confirmation.
- **Hourly history across sessions and servers** — per-step samples persist in OpenCode's global plugin store (up to 2,000 recent steps), surviving restarts, new sessions and server switches. Duplicate events from multiple windows are deduplicated.
- **Subagents included by default** — live estimates and global history include descendant sessions. The prompt average counts only steps of the selected conversation. In pill mode, click the subagent pill for individual speeds.
- **Keyboard and commands** — `Ctrl+Alt+S` (`⌘⌥S` on macOS) toggles the panel, `/speed` toggles it from the prompt and **Toggle Speed panel** is in the command palette.
- **Configuration** — settings save immediately. Change the range and chart type above the chart or in **Settings → TPS History**. Other controls sit at the bottom of the panel.
- **Live window** — the rolling estimate window is configurable (1, 2 or 3 seconds; default 2 s), so you can trade responsiveness for stability.
- **9 interface languages** — English, Spanish, French, German, Italian, Dutch, Japanese, Simplified Chinese and Traditional Chinese, following the app's locale and number formatting.
- **No extra dependencies** — host UI components and locale catalogs. No API keys, telemetry or extra model requests.

## Screenshots and demo

### Live token speed in the chat

![Live prompt reading to the right of the model selector](assets/chat-live.png)

![Live token speed updating while the model streams](assets/live-chat.gif)

![Optional composer pill detail with the full model name and last-hour average](assets/pill-detail.png)

### Narrow window

![Optional aligned Thinking indicator and the same live speed in the prompt](assets/minimal-view.png)

### Speed panel and in-panel settings

![Speed panel with range and chart controls above the line chart, three-hour moving average, collapsible sections and panel settings](assets/speed-panel.png)

![Switching chart modes, changing the range, folding history and inspecting a candle](assets/speed-panel.gif)

![Hourly statistics and per-model averages after clicking a candle](assets/hour-details.png)

### Subagents

![Subagent composer pill and per-subagent detail popover](assets/subagent-pills.png)

![Clicking the subagent pill to show each subagent's speed](assets/subagents.gif)

Captures use OpenCode Desktop with streaming fixtures and synthetic session totals, history or subagents. See [capture notes](assets/README.md).

## Requirements

- **OpenCode Desktop 2.7.0 or later** (the native Rune desktop app, GUI plugin contract `1.22`).
- Linux, macOS or Windows.

The old Electron desktop (< 2.6) and the terminal TUI are not supported.

## Installation

### From GitHub (recommended)

```sh
opencode plugin add github:AngelCanovas/opencode-tps-history
```

Restart OpenCode Desktop if it was already open. OpenCode asks you to approve the plugin on first run and again after each update; it requests no privileged capabilities (`process`, `network`, `workspace-write`, `server-write`, etc.). You can enable or reload it under **Settings → Extensions → Plugins**.

### Manual (local folder)

```sh
git clone https://github.com/AngelCanovas/opencode-tps-history.git
mkdir -p ~/.config/opencode/plugins/opencode-tps-history
cp -r opencode-tps-history/gui/. ~/.config/opencode/plugins/opencode-tps-history/
```

OpenCode Desktop discovers GUI plugins in `~/.config/opencode/plugins`. Reload or restart the app.

### Uninstall

```sh
opencode plugin remove github:AngelCanovas/opencode-tps-history
```

For a manual install, delete `~/.config/opencode/plugins/opencode-tps-history`. Use **Clear history** in the Speed panel before removing it to delete stored samples.

## Usage

1. Send a prompt in any session.
2. Look for `~` beside the model during generation. Enable **Live tok/s in chat** for the optional second reading.
3. When streaming stops, the prompt shows the measured average without `~`. Each complete step updates it. Pauses, other conversations and chart range changes leave it unchanged.
4. Open **Speed** from either indicator, `/speed`, the command palette or `Ctrl+Alt+S` (`⌘⌥S` on macOS). Choose a time range and a chart style. Click a section title to collapse or expand it.
5. To restore the classic display, enable **Composer pills** and **Live tok/s in chat**, then turn off **Minimal view**.

## How the numbers are measured

### Live estimate (while streaming)

- Counts characters from `session.text.delta` and `session.reasoning.delta` and divides by `4` characters per token.
- The instantaneous rate uses a sliding window selected by **Live window** (1, 2 or 3 seconds; default 2 s). The first window uses the time since the first token, or the first delta if the token event is missed, so slowdowns and speedups show up within seconds instead of being averaged over the whole step.
- **Include subagents** adds active descendants to the live reading. The optional subagent pill uses a token-weighted average across active descendants.
- Delta-driven redraws are coalesced across sessions to at most 10 per second; lifecycle events (start, stream end, expiry, settings) redraw immediately. A live value goes stale after 4 seconds without activity, and the expiry timer is re-armed by the first token and every delta.
- Always prefixed with `~` and described as an estimate in tooltips — it is not a model-specific tokenizer, and hidden reasoning or tool arguments cannot be estimated from visible text.

### Exact step rate (history)

- The provider reports token counts, not throughput. The rate is calculated as `(output + reasoning) tokens / active window` from the provider's reported `output + reasoning` counts in `session.step.ended`.
- Uses the server timestamps that OpenCode Desktop injects as `eventCreated` on `session.step.first-token` and `session.step.streamed`, plus `started` from `session.step.started`. Only fully observed steps with ordered timestamps are recorded; partial data from a mid-stream reload, a failed step or a missing boundary is never invented. Durations use the server timestamps; the stored sample timestamp is local receipt time, so server clock skew does not drop valid samples.
- Charges the **decode window** (first token → stream end) or the **request window** (request start → stream end) using the same rules as OpenCode's own session-turn helper: hidden reasoning (comparing the provider's reasoning tokens with the sum of visible reasoning fragment lengths by ordinal) or a burst faster than `3000 tok/s` cannot have been decoded in the first-token window, so the request window is used instead. Tool execution time is not charged.
- Aggregates are weighted: averages are `Σ tokens / Σ measured window`, not an arithmetic mean of per-step rates. Peak steps ignore samples shorter than `250 ms`. Rapid steps are kept even above `3000 tok/s`; that figure is only the decode-versus-request heuristic.
- Stored samples are reconstructed from expected fields only on read, validated (bounded timestamps, safe-integer counts, positive durations, derived `tok/s`, bounded and sanitized model names) and capped at 2,000 entries with step-ID deduplication. `local:<message id>` identifies local-server steps; other servers use `s<8 hex>:<message id>`, a short hash of the server key rather than its address.
- The chart covers 3/6/12/24/48 consecutive local hours including the current partial hour. The 48-hour view includes dates. Repeated hours at daylight-saving transitions include UTC offsets.
- Session totals use a separate local store for the last 256 conversations with measured steps, keyed by hashed server and session identifiers. Older releases did not record session membership, so their samples remain in global history only. Clearing history resets both stores.

### Limits

- The live value is an estimate; only the provider's end-of-step token counts are authoritative.
- History aggregates across sessions and models; use the **By model** breakdown (top five models plus **Other models**) and the history window to avoid confusing a model mix change with provider degradation. It covers the selected local-hour window and at most the most recent 2,000 recorded steps.
- Steps that were already streaming when the plugin loaded or reconnected are not recorded.
- Descendant subagents are included by default (live speed, active count and history). Turning **Include subagents** off restricts live speed to the routed session and stops recording subagent steps; the main session keeps recording.

## Privacy and security

- **Host data only**: for OpenCode Go, the plugin uses `Server.Resource` to read `/api/experimental/usage/limits` from the connected OpenCode server for the selected workspace. The host caches the request by minute. No quota is persisted by the plugin. No direct provider calls, credentials or telemetry.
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
- weighted hourly/model aggregates, last-hour filters, peak threshold, 2,000-entry cap with oldest trimming and the six-model **Other** row;
- duplicate delivery across two windows sharing real stores, server isolation, wildcard-subscription fallback (including existing remote descendants without `session.created`), active-server memo invalidation, tracker eviction with a valid evicted step and stored-data sanitization;
- subagent live aggregation, subagent pill (single instantaneous, multiple weighted average, per-subagent rows), family discovery, large-family streaming priority and the **Include subagents** setting;
- fixed-width composer pill labels across speeds and locales (zero-width glyph isolation and calibrated invisible padding), plus wrapped pill detail cards showing the full model name and last-hour average;
- live indicator placement, optional pills, session isolation across servers, idle stability, reload and history clearing;
- canvas chart modes, candle statistics, time range, pointer interaction, period dialog, quota filtering and persistent collapsible sections;
- settings page and in-panel controls (inline, pills, subagents, minimal view, live window, history window), destructive confirmation for history clearing, corrupt stores, malformed events, DST hour disambiguation, 48-hour date labels and fractional-offset time zones;
- contribution withdrawal and timer disposal.

Try a local copy in the real app:

```sh
opencode-desktop --plugin-dir "$PWD/gui"
# or copy gui/ into ~/.config/opencode/plugins/opencode-tps-history/ and reload
```

### Project layout

```text
gui/
  plugin.toml        # GUI plugin manifest (id tps-history, contract 1.22, stores)
  init.js            # Window half: events, store, slot, pill, panel, command, settings page
  locales/           # en, es, fr, de, it, nl, ja, zh, zht
test/
  plugin.test.js
assets/
  chat-live.png / live-chat.gif / pill-detail.png
  minimal-view.png
  speed-panel.png / speed-panel.gif / hour-details.png
  subagent-pills.png / subagents.gif
  README.md
.github/workflows/ci.yml
AGENTS.md
CONTRIBUTING.md
SECURITY.md
CHANGELOG.md
```

## License

[MIT](LICENSE) © Angel C. ([AngelCanovas](https://github.com/AngelCanovas))
