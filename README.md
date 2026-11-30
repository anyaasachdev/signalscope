# SignalScope

**Explore the bands. Follow the signals.**

SignalScope maps Parks on the Air activity around your operating station with NOAA space weather in the same workspace. Watch who's on the air, filter by band and distance, keep a contact log, and replay recorded sessions.

## Design

An original cartoon radio neighbourhood: colourful antenna houses on rounded hills, a hand-drawn wordmark, and a route-driven illustrated world. Data panels sit on opaque cards so the artwork doesn't interfere with reading. Motion respects reduced-motion settings and can be paused. See [design notes](docs/DESIGN.md) for asset credits and implementation decisions.

## Run locally

Python 3.12+ and Node.js 22+ recommended. Node is only needed for tests; the site has no build step.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m backend.server --port 8001 --collect
```

Open **http://localhost:8001**. The local server provides the archive API and polls POTA/NOAA every ten minutes. The browser also refreshes live feeds every minute. Use HTTP rather than opening `index.html` directly — ES modules and fetch requests need a web origin. No API keys required.

## What's in here

- Leaflet map with band-coloured markers, clustering, bearing lines, and 500/1,500/3,000/6,000 km range rings
- Station location via city search, Maidenhead grid, coordinates, device GPS, or map click — all persist locally
- Station-relative distances, bearings, and distance buckets across the whole interface
- Shared filters: band, mode, search, source, age, and distance — applied to both map and list
- Activity recommendations with target distance ranges and honest evidence language
- Twelve band cards showing activity status, median distance, and RBN SNR
- Chart.js 48-hour activity chart with per-band series and UTC/local toggle; gaps stay gaps
- UTC-hour band heatmap (24h / 48h / 7 days) with clickable historical exploration
- Contact board — pin, note, and export contacts; stored locally, no account needed
- Replay mode: records successful live fetches in IndexedDB while the page is open, keeps the newest 120 snapshots, supports scrubbing and playback
- Park trips: illustrated neighbourhood stops populated by real POTA spots
- Historical CW model from RBN archives, with separate training/evaluation periods
- Archive query and collector health (requires the local server)

## Repository layout

```text
SignalScope/
  collector/collect.py          # requests-based collection, normalization, history
  model/train.py               # coverage gates, training, evaluation, export
  model/results.json           # actual model state; no invented metrics
  site/
    index.html
    style.css                  # base app layout
    hilltown.css               # neighbourhood visual system
    world.css                  # full-screen flat-world composition
    app.js                     # interface, Leaflet, Chart.js, data loading
    core.js                    # geography, Maidenhead, freshness, inference
    assets/
  data/
    spots_YYYY-MM-DD.csv       # created from actual observations
    coverage.json              # created on first successful POTA collection
  tests/
  backend/server.py            # local archive server
  requirements.txt
  package.json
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

The browser reads `data/*.json` from the same deployment and fetches live POTA/NOAA directly. Only the collector contacts those feeds on a schedule. Location search sends a single explicit query to Nominatim — no autocomplete.

## GitHub Actions setup

1. Create a new **public** `signalscope` repository. Don't initialize it.
2. Push this folder:

```bash
git init -b main
git add .
git commit -m "Initial SignalScope"
git remote add origin https://github.com/YOUR_USERNAME/signalscope.git
git push -u origin main
```

3. In **Settings → Actions → General → Workflow permissions**, enable **Read and write permissions**.
4. Dispatch **Collect radio observations** once from the Actions tab to seed the data.

Collection runs every 10 minutes; model training runs daily at 03:17 UTC.

## Deploy to Vercel

1. In Vercel: **Add New → Project**, import from GitHub.
2. Set **Output Directory** to `site`. Leave build command empty. Framework: Other.
3. `vercel.json` is already configured — no further changes needed.
4. Use `main` as the Production Branch. Deploy.

The archive query and collector health panel require the local backend and won't work on the Vercel deployment. Everything else — live feed, map, contacts, activity charts, bands, replay — works as a static site.

## Run tests

```bash
npm test
python -m unittest discover -s tests -v
```

## Data sources

- [Parks on the Air](https://pota.app) — activation spots
- [NOAA Space Weather](https://www.swpc.noaa.gov) — solar flux and Kp
- [Reverse Beacon Network](https://www.reversebeacon.net) — historical CW archives
- [OpenStreetMap](https://www.openstreetmap.org/copyright) + Leaflet — map tiles
- [Nominatim](https://nominatim.org) — location search

## Dependencies

Vanilla HTML/CSS/JavaScript, Leaflet, Leaflet.markercluster, Chart.js, Python Requests, pandas, scikit-learn, GitHub Actions, Vercel. Fonts: Baloo 2, Schoolbell, Nunito — all OFL/Apache licensed, included with their license files.

## Limitations

POTA snapshots every 10 minutes; short activations can be missed. Spots reflect operator reporting, not every signal on the air. SNR values come from a different receiving station. NOAA conditions are broad context, not path forecasts. The model needs seven days of real collection before it activates.
