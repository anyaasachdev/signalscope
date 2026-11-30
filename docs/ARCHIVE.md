# Archive, monitoring and park trips

Run `npm run dev` or `python3 -m backend.server --port 8001 --collect`, then open http://localhost:8001. The service binds only to loopback. It serves the existing static frontend and a Python standard-library API backed by SQLite. `--collect` starts a background collector immediately and every ten minutes; browser live refreshes remain independent and run every minute. Without that flag the API reads already collected files. The existing preview on port 8000 remains usable and connects to the loopback archive service on port 8001. The API permits read-only browser access from the two explicit localhost/127.0.0.1 port-8000 origins, without credential headers. Keep using your existing preview origin to retain its saved station, contacts and replay recordings.

## Data flow

The collector validates POTA/NOAA responses, preserves last successful source data independently, appends deduplicated CSV observations, writes coverage and atomically replaces JSON snapshots. Each source attempt now also records time, success/failure and elapsed milliseconds in `data/source-health.json`, bounded to 2,000 attempts across all sources. It does not retroactively invent attempt history. Existing GitHub collection workflows already include the entire data directory.

The archive imports all `data/spots_*.csv` files plus the latest/history JSON, using source file modification signatures to avoid reimporting unchanged files. Transactions upsert by spot ID; indexes support time, band, mode and park queries. Older rows remain in SQLite after static seven-day history rolls forward. SQLite files are ignored by Git and can be rebuilt from CSV. This is a persistent local archive, not an account service or a public multi-user deployment. Startup and the next archive query import changed files.

## API contract

| Endpoint | Behavior |
| --- | --- |
| `/api/history` | Newest first, with optional `band`, `mode`, `park`, `start`, `end`, `limit`, `cursor` |
| `/api/health` | Per-source status, fetch age, observation freshness and measured collector attempts |
| `/api/metrics` | Indexed row count, last 1,000 API handler durations and p95 |

Dates require a timezone, for example `2026-11-29T00:00:00Z`. Limit defaults to 50 and is bounded to 1..200. History returns `spots` and an opaque `next_cursor`; pass that cursor back with unchanged filters. Keyset pagination orders by `(spotTime DESC, spotId DESC)`, so insertion of newer records does not shift subsequent pages. The API uses parameterized filters and rejects unknown or repeated history parameters and invalid cursors. It uses no-store JSON responses. HTTP timing includes handler work and serialization, excludes network time, and is local to one server process.

Example: `/api/history?band=20m&mode=CW&limit=25`. The Field guide's Archive & collector health panel queries this endpoint directly, including filters and pagination. If the backend is not running, static previews explain its absence while leaving live tools usable.

## Real park trips

The visible radio companion opens a separate illustrated destination explorer from every tab. Destinations group actual park references from the current POTA snapshot. Only a successful snapshot fetched within two minutes and spots from the past hour qualify. The explorer shows up to 24 recently spotted parks. Arrow keys and buttons travel between them, with the mascot arriving at each stop. The radio opens/collapses callsigns; band signs open the park's matching map filter. Contact buttons use the existing editable contact form without automatically marking anyone worked.

Refreshing updates counts, bands and callsigns in place. It keeps a visited park selected even when feed order changes. A park absent from the qualifying feed stays visible with its last details, explicitly inactive and with data actions disabled. No fake activations or generated park names are used. Terrain variants are deterministic illustrations, not geographic claims. The art caption states this distinction. Live bands change the signs and current activity controls the antenna waves. Reduced-motion settings and the existing pause control stop decorative animation. Native dialog focus, Escape and a return button keep the trip usable independently of the main tab controls.

## Verification and portfolio evidence

Run `npm test` and `python3 -m unittest discover -s tests -p 'test_*.py'`. Archive tests cover bounded/parameterized queries, UTC filters, cursor ordering, complete CSV import, idempotent retention, HTTP status/header contracts and measured source failures. Park-trip tests cover grouping, rejected stale/failed/future feeds, excluded old spots and stable scene variants. Browser checks exercised actual POTA destinations, next-park travel, a one-park map handoff, archive filtering, collector status and the phone layout.

Run `python3 scripts/benchmark_archive.py` to regenerate `docs/benchmark-results.json`. It measures real collected records and a separately labelled 100,000-row synthetic scale fixture in temporary databases. It does not alter the project archive. It reports p50/p95 for indexed band-page queries and optional subsequent keyset pages, including JSON decode, over 200 iterations. Query plans confirm the band index. These are warm local query measurements, not production load tests, end-to-end network latency or evidence of 100,000 real observations.

A defensible resume description: “Built a live amateur-radio explorer with validated POTA/NOAA ingestion, indexed SQLite history, cursor pagination, source-health instrumentation, persistent snapshot replay and activity-driven interactive park scenes.” Add measured numbers only with their local/synthetic scope stated.
