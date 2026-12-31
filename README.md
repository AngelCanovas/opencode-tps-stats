# TPS Stats for OpenCode Desktop

[![CI](https://github.com/AngelCanovas/opencode-tps-stats/actions/workflows/ci.yml/badge.svg)](https://github.com/AngelCanovas/opencode-tps-stats/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode Desktop 2.7+](https://img.shields.io/badge/OpenCode%20Desktop-2.7%2B-111111)](https://opencode.ai)
[![GUI contract 1.22](https://img.shields.io/badge/GUI%20contract-1.22-informational)](https://opencode.ai/docs/build/plugins/gui)
[![Languages: 9](https://img.shields.io/badge/languages-9-2ea44f)](gui/locales)

How much of my plan is left? Is the AI responding more slowly than usual? TPS Stats adds a **live indicator** to the conversation and a **Token stats tab** to compare models over time. You can also check which agents are active and how fast each one is working.

![TPS Stats in OpenCode Desktop: the indicator highlights 101.5 tokens per second and 82% weekly usage. The Token stats tab charts hourly averages and breaks them down by model.](assets/overview.png)

In these [demo screenshots](assets/README.md), **101.5 tok/s** estimates how fast the AI is writing. **82% 7d** means 82% of the weekly allowance is used, leaving **18%**. The indicator shows only the usage periods reported by the provider. The chart shows 48 hours of sample history.

I designed the indicator and the tab, coordinated AI agents during development, and tested the plugin in my own sessions. The plugin separates live estimates from completed measurements and keeps each provider’s quota separate. [59 automated tests](test/plugin.test.js) passed for v1.5.0 using a simulated host.

## Installation

Requires [OpenCode Desktop](https://opencode.ai) 2.7.0 or later on Linux, macOS or Windows and the `opencode` CLI. The interface uses the native Rune app's experimental GUI contract 1.22. It does not appear in the terminal or the legacy Electron app.

```sh
opencode plugin add github:AngelCanovas/opencode-tps-stats
```

1. In Desktop, select the app's own server. Open **Settings → Extensions → Plugins** and approve **TPS Stats**.
2. Send a message. The `~` beside the model marks a live estimate. Once the step finishes, the indicator shows the measured conversation average.
3. Click the indicator or type `/speed` to open **Token stats**. The keyboard shortcut is `Ctrl+Alt+S` (`⌘⌥S` on macOS).

The package includes a [server component](server/index.mjs) that observes Codex usage on existing responses. Server plugins run inside OpenCode. Review [permissions and data handling](#privacy-and-security) before installing. Desktop asks for approval again when GUI files change.

**Upgrading from a manual copy?** Move the old `gui/` copy outside `~/.config/opencode/plugins/` before installing the package. The GUI ID stays `tps-history` to preserve history. Go usage now comes from OpenCode Console only.

[Subscription support](#subscription-quota) · [Update or remove](#manage-the-plugin) · [How speed is measured](#how-the-numbers-are-measured) · [Release notes](CHANGELOG.md)

## Features

### Monitor subagents

Open the subagent indicator to see each active agent's speed and context usage, such as `48k / 200k`. **Include subagents** is on by default and works independently of the fixed speed pill. The conversation average counts only the main session.

![Two active subagents with separate context rings and speed estimates](assets/subagents.gif)

### Choose where the numbers appear

By default, speed and quota sit beside the model. In **Settings → TPS Stats** or **Panel settings**, choose **Fixed speed pill above prompt** for a persistent summary, or **Live tok/s below chat message** for an inline reading.

![OpenCode Desktop streaming a reply with token speed and demo subscription usage beside the selected model](assets/chat-live.gif)

<details>
<summary>Preview the fixed pill and inline mode</summary>

![Fixed pill showing subscription usage, model and last-hour average](assets/pill-detail.png)

![Inline quota and token speed below the active assistant message](assets/inline-chat.gif)

</details>

### Compare performance over time

The panel keeps up to 2,000 measured steps across sessions. Pick one of six intervals from one minute to one day. The chart shows the last 48 intervals as bars, a line, candles, a sparkline or token volume. Click a bucket to inspect it or choose **Details** for the whole period.

Expand a model to check its provider, compare averages by interval, or inspect automatic and manual compactions. A context ring shows how much of the current model's context window is in use when both values are available.

<details>
<summary>View the chart, breakdowns and panel settings</summary>

![Token stats panel with chart controls, context usage, model breakdown and settings](assets/speed-panel.png)

</details>

The [demo captures](assets/README.md) use the Desktop renderer with sample usage, history and subagent sessions.

## Subscription quota

Percentages show **usage**, so 80% means 20% remains. Each window is independent. A value above 75% turns yellow; an exhausted window turns red. Turn off **Show subscription quota** to hide readings in all views.

| Selected provider | Source | Windows |
| --- | --- | --- |
| ChatGPT / Codex (`openai`) | `x-codex-*` response headers or `codex.rate_limits` WebSocket events | 5h and/or 7d, identified by duration |
| Claude Agent (`claude-agent`) | `native["claude-agent"].rateLimit` at the end of a step | 5h and/or 7d |
| OpenCode Go (`opencode-go`) | OpenCode Console usage for the current workspace | 5h, 7d, monthly (`30d` denotes the billing cycle) |

ChatGPT readings require the server component. [OpenCode may use HTTP](https://opencode.ai/docs/providers/) for providers with HTTP hooks. Claude Agent reports usage at step completion through [native step metadata](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/plugin/provider/claude-agent/language-model/convert-claude-stream.ts). An Anthropic API key alone does not provide Claude plan usage.

**No quota visible?** Start a response in the current session. ChatGPT and Claude Agent need a fresh reading after a reload or account change. If a provider omits a window or its reset time has passed, that window stays hidden. Go accounts using only an API key may have no Console meters. Context usage and API request limits are separate from subscription usage.

## Manage the plugin

### Updates

To check the installation and update it manually:

```sh
opencode plugin list
opencode plugin update github:AngelCanovas/opencode-tps-stats
```

On a fresh OpenCode 2.7.0 server, the first list can be empty while plugins load. Open a workspace or run `opencode models`, then check `opencode plugin list` again. The installed package ID is `opencode-tps-stats`.

The plain GitHub target stays on the installed revision until you update it. To follow the main branch automatically, use `github:AngelCanovas/opencode-tps-stats#main` **instead** when installing. See [OpenCode's plugin guide](https://opencode.ai/docs/plugins/#manage).

### Local development

Clone the repository and add its absolute directory to the `plugins` array in your global `opencode.json(c)`:

```json
{
  "plugins": ["/absolute/path/to/opencode-tps-stats"]
}
```

Use the checkout root to load both the server hooks and the Desktop interface. Avoid enabling a local and a GitHub installation at the same time.

### Uninstall

```sh
opencode plugin remove github:AngelCanovas/opencode-tps-stats
```

For a local checkout, remove its path from `plugins`. To delete stored data, use **Clear history** in the panel before uninstalling.

## How the numbers are measured

### Live estimate (while streaming)

- Counts characters from `session.text.delta` and `session.reasoning.delta` and divides by `4` characters per token.
- The instantaneous rate uses a sliding window selected by **Live window** (1, 2 or 3 seconds; default 2 s). The first window uses the time since the first token, or the first delta if the token event is missed, so slowdowns and speedups show up within seconds instead of being averaged over the whole step.
- **Include subagents** adds active descendants to the live reading. The subagent pill appears independently of the fixed speed pill setting and uses an average weighted by the number of characters each active descendant has streamed.
- Delta-driven redraws are coalesced across sessions to at most 10 per second; lifecycle events (start, stream end, expiry, settings) redraw immediately. A live value goes stale after 4 seconds without activity, and the expiry timer is re-armed by the first token and every delta.
- Always prefixed with `~` and described as an estimate in tooltips — it is not a model-specific tokenizer, and hidden reasoning or tool arguments cannot be estimated from visible text.

### Measured step rate (history)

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

- **Quota data**: the server hooks read specific Codex quota headers and limit frames from existing traffic. They publish an ephemeral `rpc.tps-stats.quota` event containing session ID, provider ID, percentages and reset times to subscribed clients. The GUI keeps up to 256 snapshots in memory. Go uses the read-only `/api/experimental/usage/limits` resource. No quota data is written to plugin stores.
- **Permissions**: the GUI requests no privileged capabilities. The display toggle affects the GUI only. To stop the server hooks as well, remove the package or disable its server ID (`-opencode-tps-stats`) in your plugin configuration.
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

OpenCode Desktop already shows a final `tok/s` in the reply footer. TPS Stats adds live feedback, subscription usage and a history you can explore by interval and model.

Other projects worth a look:

- [`dhelgerson/opencode-tps-meter`](https://github.com/dhelgerson/opencode-tps-meter) — Desktop header badge and TUI footer, with per-session character/token calibration.
- [`Kxrbx/opencode-token-speed-counter`](https://github.com/Kxrbx/opencode-token-speed-counter) — Desktop composer pill with live and final values.
- [`blinkspark/opencode-tps-plugin`](https://github.com/blinkspark/opencode-tps-plugin) — Desktop session header and TUI with per-model breakdowns.
- [`babico/opencode-tps`](https://github.com/babico/opencode-tps) — TUI and Desktop pill with TPS, session average and TTFT.
- [`M-BSquared/OverAllTokenSpeed`](https://github.com/M-BSquared/OverAllTokenSpeed) — Desktop composer pill with a live graph and per-model/session breakdowns.
- [`ChiR24/opencode-tps-meter`](https://github.com/ChiR24/opencode-tps-meter) — Terminal and Desktop meter with a per-model dashboard.
- [`@rizal72/oc-tps-meter`](https://github.com/rizal72/opencode-plugins) — Desktop gauge and per-step bar chart for the current session.

## Development

No build step or runtime dependencies are required. Run the tests with Node.js 22 or later.

```sh
npm test
```

The tests use synthetic server responses and a mock Desktop host. They cover:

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
- ChatGPT HTTP and WebSocket quota, Claude usage, unavailable Console data, invalid and expired windows, account changes and session isolation; compaction counts/details, duplicate suppression and history reset;
- model rows have no leading icon; provider/interval details expand with L-shaped connectors and icons; + menu launcher exposes the published toggle shortcut;
- settings page and in-panel controls (live chat, pills, subagents, quota, live smoothing, chart style, interval), destructive confirmation for history clearing, corrupt stores, malformed events, DST hour disambiguation, date labels and fractional-offset time zones;
- contribution withdrawal and timer disposal.

See [Local development](#local-development) to load both parts from a checkout.

### Project layout

```text
server/index.mjs     # Passive usage hooks and the quota event schema
gui/
  plugin.toml        # GUI plugin manifest (display name TPS Stats; internal id tps-history kept for stored-data compatibility)
  init.js            # Window half: events, store, slots, pill capsule/popover, panel, command, settings page
  locales/           # en, es, fr, de, it, nl, ja, zh, zht
test/
  plugin.test.js
assets/
  overview.png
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
