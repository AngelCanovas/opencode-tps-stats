# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 1.x | ✅ |

## Reporting a vulnerability

Please report security issues privately through GitHub:

1. Open the repository's **Security** tab.
2. Select **Report a vulnerability** (GitHub private vulnerability reporting).
3. Include the affected version, a description of the impact and, if possible, a minimal reproduction.

Do not open a public issue for security problems. You can expect an acknowledgement within a few days and a coordinated fix and disclosure.

## Scope and design

TPS Stats has a Desktop UI and an OpenCode server component. Only install server plugins you trust.

- no telemetry, direct provider requests, credential access or external dependencies;
- the GUI reads Go meters from the connected server’s `/api/experimental/usage/limits` resource. It never requests provider settings;
- server hooks observe Codex HTTP quota headers and WebSocket limit events. The GUI reads Claude Agent usage from step metadata. They do not consume HTTP bodies or modify requests or responses. Ephemeral quota events carry only session ID, provider ID, percentages and reset times. Subscribed clients may receive them even when the GUI display is off. Remove or disable the package to stop the hooks;
- quota snapshots are held in memory and cleared on account changes;
- no privileged capabilities declared in `gui/plugin.toml`;
- no dynamic code evaluation, HTML injection or custom CSS;
- all event payloads and persisted samples are validated, reconstructed from expected fields and bounded before use;
- stored history is capped at 2,000 samples; active trackers, subagent relationship bookkeeping and reasoning fragments are bounded per window;
- persisted sample IDs use a short hash for non-local servers and never contain raw server addresses;
- model strings are stripped of control and bidirectional formatting characters before display or storage.

Reports about the OpenCode Desktop host itself should go to the [OpenCode repository](https://github.com/anomalyco/opencode/security).
