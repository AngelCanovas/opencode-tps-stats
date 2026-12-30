# Assets

All images and GIFs here are rendered by the real **OpenCode Desktop** application with TPS History loaded, using the desktop renderer's headless fixture scenes (`--scene streaming`) and scripted keyboard/mouse input. The conversation text belongs to OpenCode Desktop's built-in streaming fixture, not to this plugin.

| File | Shows | Data notes |
| --- | --- | --- |
| `chat-live.png` | Live prompt tok/s with Go quota on its left (5h normal, weekly warning in yellow) | Streaming fixture with demo quota values (68% / 82%) injected in a temporary copy |
| `live-chat.gif` | Live prompt estimate updating during generation | Real streaming fixture (non-Go provider, so no quota is shown) |
| `quota-chat.png` | Close-up of the prompt toolbar: `68% 5h` grey and `82% 7d` yellow left of `~tok/s` | Same demo quota copy and streaming fixture |
| `pill-detail.png` | Optional fixed pill detail card with wrapped model name and last-hour average | Demo history sample seeded in a temporary copy with a long model name; idle session fixture |
| `inline-chat.png` | Live tok/s below the active response with colored quota on its left and the prompt speed cleared | Streaming fixture with inline enabled and demo quota values |
| `speed-panel.png` | Chart interval selector (top and bottom settings), bars chart, expanded model provider and interval range details with L connectors | Synthetic 48-hour steps seeded in a temporary copy; 1h interval |
| `speed-panel.gif` | Switching to Candles, selecting 30min interval, expanding a model provider, folding history and hovering the chart | Same synthetic history |
| `hour-details.png` | Interval dialog opened by clicking a candle: weighted stats and model row with expandable provider | Same synthetic history |
| `subagent-pills.png` | Optional chat inline line, composer pills and the subagent pill detail popover with one speed line per subagent | Subagent sessions seeded in a temporary plugin copy; main stream is the real fixture |
| `subagents.gif` | Clicking the subagent composer pill to reveal each subagent's speed | Same demo subagent states as above; main stream is the real fixture |

The chat, prompt and inline captures use demo quota percentages injected in a temporary copy (`goQuota` mocked in memory); no credentials or private conversations are shown. Pill captures use the optional classic layout.

## Regenerating locally

With `opencode-dev` available on Linux:

```sh
# Real chat live capture
opencode-dev --scene streaming --size 1440x900 --at 1.4 --snap chat-live-raw.png
# Inline chat line (temporary copy with inline enabled and demo quota)
HOME=/tmp/tps-inline-home opencode-dev --scene streaming --size 1440x900 --at 1.3 --snap inline-raw.png

# Open the Speed panel during a headless run (keyboard shortcut)
cat > open-speed.json <<'EOF'
[{"t": 0.4, "type": "key", "name": "s", "cmd": true, "alt": true}]
EOF
opencode-dev --scene streaming --size 1440x1000 --at 1.4 --script open-speed.json --snap panel-raw.png
```

GIFs were encoded with `ffmpeg` (palettegen/paletteuse) from `--video` captures of the same scenes, cropped to the relevant chat or panel region and downscaled for the README.
