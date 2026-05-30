# Skull King Scorer

A standalone, offline-capable score keeper for the [Skull King](https://en.wikipedia.org/wiki/Skull_King) card game.

- **Pure static site** — single self-contained `index.html` (inline CSS/JS, no build step, no dependencies).
- **Installable PWA** — add it to your phone's home screen and it runs without a connection.
- **Local only** — game state is saved in `localStorage`; nothing is sent to any server.

## Features

- Per-round bid / tricks-won / bonus entry with live score preview
- Bids default to 0 and lock in when you tap **Save & Next**
- Bonus picker (presets 0–50 or a custom amount)
- Optional "bonus only if bid is hit" scoring rule
- Rotating round-starter highlight and a per-round bid tally
- Scoreboard + cumulative score graph
- Mobile-first, touch-friendly layout

## Run locally

A local HTTP server is required (service workers and the manifest don't work over `file://`):

```bash
python3 -m http.server   # then open http://localhost:8000
```

## Files

| File | Purpose |
|------|---------|
| `index.html` | The entire app (markup, styles, logic) |
| `skull_king.webmanifest` | PWA manifest |
| `skull_king-sw.js` | Service worker for offline caching |
| `skull_king-icon.svg` | App icon |

## Deploy

Served via GitHub Pages from the `main` branch root. Push to `main` to publish.
After changing the app, bump `CACHE` in `skull_king-sw.js` so installed clients pick up the new version.
