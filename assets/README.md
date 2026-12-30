# Assets

All images and GIFs here are rendered by the real **OpenCode Desktop** application with TPS History loaded, using the desktop renderer's headless fixture scenes (`--scene streaming`) and scripted keyboard/mouse input. The conversation text belongs to OpenCode Desktop's built-in streaming fixture, not to this plugin.

| File | Shows | Data notes |
| --- | --- | --- |
| `chat-live.png` | Live prompt reading, chat indicator off | Desktop streaming fixture |
| `live-chat.gif` | Live prompt estimate during generation | Same streaming fixture |
| `pill-detail.png` | Composer pill detail card with the wrapped full model name and last-hour average | Demo history sample seeded in a temporary plugin copy with a long model name; idle session fixture |
| `minimal-view.png` | Optional second reading beside Thinking at 620 pt | Streaming fixture with inline enabled |
| `speed-panel.png` | Line and three-hour average with all four sections expanded | Synthetic steps in a temporary copy, six-hour range |
| `speed-panel.gif` | Crosshair, chart modes, time range and folding history | Twelve hours of synthetic samples |
| `hour-details.png` | Hour dialog opened by clicking a candle | Same synthetic history |
| `subagent-pills.png` | Chat inline line, composer pills and the subagent pill detail popover with one speed line per subagent | Subagent sessions seeded in a temporary plugin copy (demo data); main stream is the real fixture |
| `subagents.gif` | Clicking the subagent composer pill to reveal each subagent's speed | Same demo subagent states as above; main stream is the real fixture |

The toolbar captures show live estimates without quota data. Pill captures use the optional classic layout. No private conversations are shown.

## Regenerating locally

With `opencode-dev` available on Linux:

```sh
# Real chat live capture
opencode-dev --scene streaming --size 1440x900 --at 1.4 --snap chat-live-raw.png
# Narrow window (temporary copy with inline enabled)
HOME=/tmp/tps-minimal-home opencode-dev --scene streaming --size 620x750 --at 1.4 --snap minimal-raw.png

# Open the Speed panel during a headless run (keyboard shortcut)
cat > open-speed.json <<'EOF'
[{"t": 0.4, "type": "key", "name": "s", "cmd": true, "alt": true}]
EOF
opencode-dev --scene streaming --size 1440x1000 --at 1.4 --script open-speed.json --snap panel-raw.png
```

GIFs were encoded with `ffmpeg` (palettegen/paletteuse) from `--video` captures of the same scenes, cropped to the relevant chat or panel region and downscaled for the README.
