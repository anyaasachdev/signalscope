# SignalScope

I'm KE2JDL, a licensed amateur radio operator who mostly listens. Transmitting felt intimidating, so I started exploring Parks on the Air activity from the receive side first. SignalScope is what I built to make that easier.

It maps live POTA spots around your station, shows space weather conditions, tracks which bands have activity, and keeps a contact log in one place, with no account needed.

## What it does

- Live POTA spot map with band-colored markers, clustering, bearing lines, range rings at 500 / 1,500 / 3,000 / 6,000 km
- Station location via city search, Maidenhead grid, coordinates, GPS, or map click, saved locally
- Station-relative distance and bearing across the whole interface
- Filters for band, mode, source, age and distance, shared between the map and the list
- Activity recommendations for your target range
- Twelve band cards with activity status, median distance, and RBN SNR
- 48-hour activity chart with per-band series and UTC/local toggle
- UTC-hour band heatmap (24 h / 48 h / 7 days) with historical exploration
- Contact board to pin spots, write notes and export them, stored locally
- Replay mode to scrub through recorded live snapshots in IndexedDB
- Illustrated neighborhood stops driven by real POTA spots
- CW activity model trained on RBN archives

## Run locally

Python 3.12+ and Node.js 22+. Node is only needed for tests; the site has no build step.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m backend.server --port 8001 --collect
```

Open **http://localhost:8001**. The local server provides the archive API and polls POTA/NOAA every 10 minutes. Use HTTP rather than opening `index.html` directly, since ES modules need a web origin. No API keys required.

## Repository layout

```text
SignalScope/
  collector/collect.py     # collection, normalization, history
  model/train.py           # coverage gates, training, evaluation, export
  site/
    index.html
    style.css              # app layout
    hilltown.css           # neighborhood visual system
    world.css              # full-screen flat-world composition
    app.js                 # interface, Leaflet, Chart.js, data loading
    core.js                # geography, Maidenhead, freshness, inference
    assets/
  tests/
  backend/server.py        # local archive server
  vercel.json
```

## Architecture

```mermaid
flowchart TD
  P["POTA + NOAA"] --> C["GitHub Actions collector"]
  C --> D["Repository: CSV + JSON"]
  D --> V["Vercel static deployment"]
  V --> F["Station-relative map + analytics"]
  D --> T["Daily model training"]
  T --> D
```

The browser reads `data/*.json` from the deployment and fetches live POTA/NOAA directly. Only the collector contacts those feeds on a schedule. Location search sends a single explicit query to Nominatim, with no autocomplete.

## Data collection

Two GitHub Actions workflows write data back to the repository. `collect.yml` is scheduled every 10 minutes and commits new POTA and NOAA observations, and `train.yml` retrains the CW model daily at 03:17 UTC. GitHub delays scheduled runs on busy days, so in practice collection lands every few hours. Both need **Read and write permissions** under Settings, Actions, General, Workflow permissions.

## Deploy to Vercel

1. **Add New → Project**, import from GitHub.
2. Set **Output Directory** to `site`. Leave build command empty. Framework: Other.
3. `vercel.json` is already configured.
4. Use `main` as the Production Branch.

The archive query and collector health panel need the local backend and won't work on Vercel. The live feed, map, contacts, charts and replay all work as a static site.

## Tests

```bash
npm test
python -m unittest discover -s tests -v
```

## Data sources

- [Parks on the Air](https://pota.app): activation spots
- [NOAA Space Weather](https://www.swpc.noaa.gov): solar flux and Kp
- [Reverse Beacon Network](https://www.reversebeacon.net): historical CW archives
- [OpenStreetMap](https://www.openstreetmap.org/copyright) + Leaflet: map tiles
- [Nominatim](https://nominatim.org): location search

## How I built it

I wrote a lot of SignalScope myself and used Claude Code as a coding partner along the way. It helped me pick the stack, fix bugs, write parts of the code and set up the tests and GitHub Actions. The idea, the features and the design choices are mine, and I tested the site against live POTA activity as a listener.

## What I'd do next

The replay feature records snapshots in IndexedDB while the page is open, but there's no way to export or share a recording yet. I'd also like to add propagation path overlays using ionospheric models, and eventually a mobile-first view that just shows "is anyone on the air right now near me."

## Limitations

The collector is scheduled every 10 minutes but often runs less often, so short activations can be missed. Spots reflect operator reporting, not every signal on the air. SNR values come from the receiving station's end, not yours. NOAA conditions are broad context, not path forecasts. The CW model needs seven days of real collection before it activates.
