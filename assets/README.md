# Assets

All images and GIFs here are rendered by the real **OpenCode Desktop** application with TPS Stats loaded, using the desktop renderer's headless fixture scenes (`--scene streaming`) and scripted input. The conversation text belongs to OpenCode Desktop's built-in streaming fixture, not to this plugin.

| File | Shows | Data notes |
| --- | --- | --- |
| `overview.png` | Annotated comparison of the fixed indicator and the Token stats tab | Crops of `pill-detail.png` and `speed-panel.png` from separate demo sessions. Headings, outlines and captions are editorial annotations. The readings are unchanged. |
| `chat-live.gif` | Default prompt (no inline chat line) updating live tok/s first next to the model selector followed by compact colored Go quota, alongside dynamic fixture messages and the composer during generation | Real streaming fixture with demo quota values (68% 5h, 82% 7d warning, 50% 30d normal) injected in a temporary copy |
| `pill-detail.png` | Optional speed pill capsule and its detail popover: prompt-style colored quota with faint `·` separators, last-hour average, wrapped full model name, peak step and **Open stats** action | Demo history sample seeded in a temporary copy with a long model name and demo quota (68% 5h, 82% 7d warning, 50% 30d normal) |
| `inline-chat.gif` | Optional inline live tok/s (with colored quota on its left) updating on the line below **Thinking** | Streaming fixture with inline enabled and demo quota values in a temporary copy |
| `speed-panel.png` | Global Token stats panel: top interval selector, chart, compaction count, interval/compaction icon rows, hover headers and panel settings (900 px wide) | Synthetic 48-hour steps and demo compaction totals seeded in a temporary copy |
| `subagents.gif` | Optional speed pill and subagent pill with the detail popover showing per-subagent context progress rings, compact `used/limit` values and speeds | Synthetic active subagents (`Researcher` 48k/200k, `Reviewer` 126k/200k) seeded in a temporary plugin copy; subagent pill visible independently of live speed |

The chat, pill and inline captures inject demo OpenCode Go quota percentages in memory and synthetic history/long-model or subagent fixtures where needed; no credentials, provider keys or private conversations are shown. Pill captures use the optional fixed-pill layout.


## Regenerating locally

With `opencode-dev` available on Linux:

```sh
# Real chat live capture
opencode-dev --scene streaming --size 1440x900 --at 1.4 --snap chat-live-raw.png
# Inline chat line (temporary copy with inline enabled and demo quota)
HOME=/tmp/tps-inline-home opencode-dev --scene streaming --size 1440x900 --at 1.3 --snap inline-raw.png

# Open the Token stats panel during a headless run (keyboard shortcut)
cat > open-speed.json <<'EOF'
[{"t": 0.4, "type": "key", "name": "s", "cmd": true, "alt": true}]
EOF
opencode-dev --scene streaming --size 1440x1000 --at 1.4 --script open-speed.json --snap panel-raw.png
```

GIFs were encoded with `ffmpeg` (palettegen/paletteuse) from `--video` captures of the same scenes, cropped to the relevant chat or panel region and downscaled for the README.
