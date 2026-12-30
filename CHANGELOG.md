# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/).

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
