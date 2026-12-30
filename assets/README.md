# Assets

All images and GIFs here are rendered by the real **OpenCode Desktop** application with TPS History loaded, using the desktop renderer's headless fixture scenes (`--scene streaming`) and scripted keyboard/mouse input. The conversation text belongs to OpenCode Desktop's built-in streaming fixture, not to this plugin.

| File | Shows | Data notes |
| --- | --- | --- |
| `chat-live.png` | Live `~tok/s` line under the active assistant turn and the fixed-width composer pill in the chat area | Real streaming fixture driving the installed plugin (no seeded history) |
| `live-chat.gif` | The live estimate and fixed-width pill updating while the fixture streams | Real streaming fixture driving the installed plugin |
| `pill-detail.png` | Composer pill detail card with the wrapped full model name and last-hour average | Demo history sample seeded in a temporary plugin copy with a long model name; idle session fixture |
| `minimal-view.png` | Minimal view: only a clickable `~tok/s` on the Working/Thinking line, no composer pills or footer line | Real streaming fixture; Minimal view enabled in a temporary plugin copy |
| `speed-panel.png` | Speed panel opened with `Ctrl+Alt+S`: chart type line above the history chart, recorded history, per-model breakdown, hourly rows and Panel settings at the bottom | 6-hour demo history seeded in a temporary plugin copy (window set to 6 h so the whole panel including settings fits) |
| `speed-panel.gif` | Opening the panel and switching the chart between Bars, Line, Spark and Tokens | Same seeded 6-hour demo history |
| `subagent-pills.png` | Chat inline line, composer pills and the subagent pill detail popover with one speed line per subagent | Subagent sessions seeded in a temporary plugin copy (demo data); main stream is the real fixture |
| `subagents.gif` | Clicking the subagent composer pill to reveal each subagent's speed | Same demo subagent states as above; main stream is the real fixture |

The panel, pill-detail and subagent screenshots are labelled here as demo data: they use the production plugin code, components and host renderer, with synthetic samples/active subagents injected in a temporary copy so the recorded-history and multi-subagent states can be shown without exposing a private conversation.

## Regenerating locally

With `opencode-dev` available on Linux:

```sh
# Real chat live capture
opencode-dev --scene streaming --size 1440x900 --at 1.4 --snap chat-live-raw.png

# Minimal view (temporary plugin copy with settings.minimal = true)
HOME=/tmp/tps-minimal-home opencode-dev --scene streaming --size 1440x900 --at 1.4 --snap minimal-raw.png

# Open the Speed panel during a headless run (keyboard shortcut)
cat > open-speed.json <<'EOF'
[{"t": 0.4, "type": "key", "name": "s", "cmd": true, "alt": true}]
EOF
opencode-dev --scene streaming --size 1440x1000 --at 1.4 --script open-speed.json --snap panel-raw.png
```

GIFs were encoded with `ffmpeg` (palettegen/paletteuse) from `--video` captures of the same scenes, cropped to the relevant chat or panel region and downscaled for the README.
