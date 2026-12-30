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

This plugin runs inside OpenCode Desktop:

- no direct provider requests, telemetry, credentials or external dependencies;
- when Go is selected, the host reads `/api/experimental/usage/limits` from the connected OpenCode server for the current directory. The plugin displays only valid, unexpired percentages, derives warning colors/pulse in memory and persists neither the response nor the state;
- no privileged capabilities declared in `gui/plugin.toml`;
- no dynamic code evaluation, HTML injection or custom CSS;
- all event payloads and persisted samples are validated, reconstructed from expected fields and bounded before use;
- stored history is capped at 2,000 samples; active trackers, subagent relationship bookkeeping and reasoning fragments are bounded per window;
- persisted sample IDs use a short hash for non-local servers and never contain raw server addresses;
- model strings are stripped of control and bidirectional formatting characters before display or storage.

Reports about the OpenCode Desktop host itself should go to the [OpenCode repository](https://github.com/anomalyco/opencode/security).
