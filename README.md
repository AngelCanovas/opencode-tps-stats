# TPS History — token speed for OpenCode Desktop

[![CI](https://github.com/AngelCanovas/opencode-tps-history/actions/workflows/ci.yml/badge.svg)](https://github.com/AngelCanovas/opencode-tps-history/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode Desktop 2.7+](https://img.shields.io/badge/OpenCode%20Desktop-2.7%2B-111111)](https://opencode.ai)
[![GUI contract 1.22](https://img.shields.io/badge/GUI%20contract-1.22-informational)](https://opencode.ai/docs/build/plugins/gui)
[![Languages: 9](https://img.shields.io/badge/languages-9-2ea44f)](gui/locales)

An [OpenCode Desktop](https://opencode.ai) plugin that shows **tokens per second (`tok/s`)** while the model streams and keeps an **hourly throughput history** across sessions and models, so you can spot provider or model slowdowns at certain times of day.

The interface follows the app's own design language: semantic tokens, native components, keyboard shortcut, command palette entry, slash command and a settings page, with the same compact ledger style as the built-in **Context** panel.

## Features

- **Live `tok/s` in the chat** — an estimated speed line under the active assistant turn while it is thinking or streaming, always marked with `~`.
- **Composer pill** — compact, fixed-width summary above the prompt: live estimate while generating, last-hour average otherwise. Its horizontal width stays constant as digits change. Click it for a detail card with live value, wrapped last-hour average and step count, the full current/last model name (never truncated) and peak step; **Open Speed** jumps to the panel.
- **Minimal view** — optional setting that shows only a clickable `~tok/s` on the same line as OpenCode's **Working/Thinking** text, right-aligned with no extra row. It hides the chat footer line and composer pills and opens the Speed panel when clicked.
- **Speed panel** — native side panel (also available in narrow windows) built chart-first like the Context panel:
  - a **speed history chart** with a compact selector line directly above it to switch between **Bars** (hourly weighted average), **Line** (trend), **Spark** (compact sparkline) and **Tokens** (hourly token volume), inspired by [`OverAllTokenSpeed`](https://github.com/M-BSquared/OverAllTokenSpeed);
  - recent history summary (last hour weighted average, peak step, generated tokens), a **per-model breakdown**, and an hourly table (hour, weighted average `tok/s`, steps, tokens) for a configurable **6 / 12 / 24 / 48-hour window**;
  - **Panel settings** at the bottom: inline chat line, composer pills, **Include subagents**, **Minimal view**, **Live window** (1 / 2 / 3 s), **History window** (6 / 12 / 24 / 48 h) and a confirmation-protected **Clear history** action.
- **Hourly history across sessions and servers** — per-step samples persist in OpenCode's global plugin store (up to 2,000 recent steps), surviving restarts, new sessions and server switches. Duplicate events from multiple windows are deduplicated.
- **Subagents included by default** — a dedicated composer pill shows the speed of active subagents: instantaneous `tok/s` (sliding two-second estimate) with one subagent, token-weighted average with several, and a detail list with one speed line per subagent when clicked. The inline line, main pill and history also include descendant subagents; the **Include subagents** setting turns this off for live aggregation and history.
- **Keyboard and commands** — `Ctrl+Alt+S` (`⌘⌥S` on macOS) toggles the panel, `/speed` toggles it from the prompt and **Toggle Speed panel** is in the command palette.
- **Configuration everywhere** — **Settings → TPS History** edits every option (including the chart type), while the Speed panel exposes the chart-type line above the chart and the rest of **Panel settings** at the bottom; changes save immediately.
- **Live window** — the rolling estimate window is configurable (1, 2 or 3 seconds; default 2 s), so you can trade responsiveness for stability.
- **9 interface languages** — English, Spanish, French, German, Italian, Dutch, Japanese, Simplified Chinese and Traditional Chinese, following the app's locale and number formatting.
- **Zero dependencies, zero network** — two runtime files plus locale catalogs. No API keys, no telemetry, no extra model requests.

## Screenshots and demo

### Live token speed in the chat

![Live token speed under the active assistant turn and in the fixed-width composer pill](assets/chat-live.png)

![Live token speed updating while the model streams](assets/live-chat.gif)

![Composer pill detail card with the full model name and last-hour average wrapped without truncation](assets/pill-detail.png)

### Minimal view

![Minimal view showing only a clickable tok/s on the Working line, with no composer pills or chat footer line](assets/minimal-view.png)

### Speed panel and in-panel settings

![Speed panel with the chart type line above the history chart, recorded history, per-model breakdown, hourly rows and Panel settings at the bottom](assets/speed-panel.png)

![Opening the Speed panel with the keyboard shortcut and switching the chart between Bars, Line, Spark and Tokens](assets/speed-panel.gif)

### Subagents

![Subagent composer pill and per-subagent detail popover](assets/subagent-pills.png)

![Clicking the subagent pill to show each subagent's speed](assets/subagents.gif)

Screenshots and GIFs are rendered by OpenCode Desktop itself with the plugin loaded. The panel and subagent captures seed demo history/subagent data in a temporary copy to show populated states; see [assets/README.md](assets/README.md) for capture details and data notes.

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
2. While the model streams, an estimated speed line appears under the active assistant turn (`~42.3 tok/s`, plus `· 1 subagent` when a descendant subagent is generating) and in the fixed-width pill above the composer; clicking the pill shows the wrapped full model name, last-hour average and peak step. When subagents are active, a subagent composer pill shows their speed (single instantaneous, several weighted average); clicking it lists each subagent on its own line. Enable **Minimal view** to show only the clickable `~tok/s` on the `Working`/`Thinking` line instead.
3. When the step ends, the live line disappears; the provider-reported token counts are converted into the step rate recorded in history, and the pill falls back to the last-hour average.
4. Toggle the **Speed** panel from the pill, the `/speed` command, the command palette or `Ctrl+Alt+S` (`⌘⌥S` on macOS). Switch the history chart between **Bars**, **Line**, **Spark** and **Tokens** with the line just above the chart; the rest of **Panel settings** is at the bottom.
5. Tune inline line, composer pills, subagent inclusion, **Minimal view**, live window, history window, chart type and history clearing in **Settings → TPS History** or directly in the Speed panel.

## How the numbers are measured

### Live estimate (while streaming)

- Counts characters from `session.text.delta` and `session.reasoning.delta` and divides by `4` characters per token.
- The instantaneous rate uses a sliding window selected by **Live window** (1, 2 or 3 seconds; default 2 s). The first window uses the time since the first token, or the first delta if the token event is missed, so slowdowns and speedups show up within seconds instead of being averaged over the whole step.
- With the default **Include subagents** setting, active descendants of the routed session are summed into the inline line/main pill live speed and the active subagent count is added to the inline line. The dedicated subagent pill shows one subagent's instantaneous estimate, or the token-weighted average of all active subagents (`Σ speed × estimated tokens / Σ estimated tokens`), with one row per subagent in its detail list.
- Delta-driven redraws are coalesced across sessions to at most 10 per second; lifecycle events (start, stream end, expiry, settings) redraw immediately. A live value goes stale after 4 seconds without activity, and the expiry timer is re-armed by the first token and every delta.
- Always prefixed with `~` and described as an estimate in tooltips — it is not a model-specific tokenizer, and hidden reasoning or tool arguments cannot be estimated from visible text.

### Exact step rate (history)

- The provider reports token counts, not throughput. The rate is calculated as `(output + reasoning) tokens / active window` from the provider's reported `output + reasoning` counts in `session.step.ended`.
- Uses the server timestamps that OpenCode Desktop injects as `eventCreated` on `session.step.first-token` and `session.step.streamed`, plus `started` from `session.step.started`. Only fully observed steps with ordered timestamps are recorded; partial data from a mid-stream reload, a failed step or a missing boundary is never invented. Durations use the server timestamps; the stored sample timestamp is local receipt time, so server clock skew does not drop valid samples.
- Charges the **decode window** (first token → stream end) or the **request window** (request start → stream end) using the same rules as OpenCode's own session-turn helper: hidden reasoning (comparing the provider's reasoning tokens with the sum of visible reasoning fragment lengths by ordinal) or a burst faster than `3000 tok/s` cannot have been decoded in the first-token window, so the request window is used instead. Tool execution time is not charged.
- Aggregates are weighted: averages are `Σ tokens / Σ measured window`, not an arithmetic mean of per-step rates. Peak steps ignore samples shorter than `250 ms`. Rapid steps are kept even above `3000 tok/s`; that figure is only the decode-versus-request heuristic.
- Stored samples are reconstructed from expected fields only on read, validated (bounded timestamps, safe-integer counts, positive durations, derived `tok/s`, bounded and sanitized model names) and capped at 2,000 entries with step-ID deduplication. `local:<message id>` identifies local-server steps; other servers use `s<8 hex>:<message id>`, a short hash of the server key rather than its address.
- Hourly buckets are 6/12/24/48 consecutive fixed one-hour intervals aligned to the local hour boundary, so half-hour and 45-minute time-zone offsets are handled. A 48-hour window includes the local date, and repeated local hours at daylight-saving transitions add their UTC offset.

### Limits

- The live value is an estimate; only the provider's end-of-step token counts are authoritative.
- History aggregates across sessions and models; use the **By model** breakdown (top five models plus **Other models**) and the history window to avoid confusing a model mix change with provider degradation. It covers the selected local-hour window and at most the most recent 2,000 recorded steps.
- Steps that were already streaming when the plugin loaded or reconnected are not recorded.
- Descendant subagents are included by default (live speed, active count and history). Turning **Include subagents** off restricts live speed to the routed session and stops recording subagent steps; the main session keeps recording.

## Privacy and security

- **Local only**: no network requests, no external services, no credentials, no telemetry.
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
- minimal view pin/click behavior, hidden pills and footer line, and returning to the normal layout;
- all four history chart modes (Bars, Line, Spark and Tokens volume), chart selector line above the chart, and Panel settings ordered at the bottom;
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
  speed-panel.png / speed-panel.gif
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
