# Replay engineering

Replay is a local recording of successful public-feed snapshots. It does not reconstruct observations that were never recorded and is not a propagation forecast.

## Data and state boundaries

- Live fetch state remains in `app.js`; recording never overwrites it.
- A version-1 frame has an ID derived from the UTC capture minute, an exact successful-fetch timestamp, normalized spot rows and source metadata.
- Only a successful POTA fetch no more than two minutes old becomes a new recording. Reused last-good data after an outage is not recorded as fresh.
- A selected replay frame supplies map/list rows and their age clock. Distances and bearings still use the current operating station. The UI explicitly identifies the captured time and says other views remain live.
- A live refresh continues recording and updating source health without changing the selected replay frame or its displayed timestamp, even if the same capture minute is replaced in storage. JSON export includes the frozen selected frame separately when replay is active. Scrubbing updates the map/list without rebuilding unrelated charts; a changed global filter still triggers a complete refresh.
- Historical heatmap selection exits replay; those are separate timeline modes.
- House travel and navigation are decorative UI state and do not alter replay filters or source observations.

## Persistence and failure behavior

`replay-store.js` opens the versioned `signalscope.replay.v1` database and the `snapshots` object store. Insert, same-minute replacement and old-frame eviction share one read/write transaction, so two tabs cannot make retention decisions using independent stale reads. Each capture minute has at most one snapshot; a later capture wins over an out-of-order earlier one. The newest 120 frames are retained in timestamp order.

Stored frames are validated when restored. Unsupported schemas, invalid timestamps, malformed spot arrays, future-dated operator rows and inconsistent source timestamps are rejected. If IndexedDB is missing, blocked or fails, recording uses bounded session memory and the interface reports that it will not persist. Live viewing remains available.

The database currently reads retained frame data for the local timeline. Very large feeds should be profiled before increasing retention; a lazy metadata index or worker would be an appropriate measured optimization. This is a local recording feature, not a deployed server archive or an unlimited offline database.

## Playback

Playback advances through real frames at a user-selected speed. A gap over 150 seconds pauses automatic advancement and explains the missing interval. Next and the timeline can explicitly move across the gap. Ending playback leaves the final frame visible until the user returns to Live. Selected recordings retired by retention are replaced by the oldest retained frame with an explicit message.

## Evidence

Automated cases cover stale/failed/future captures, snapshot isolation from live mutations, idempotence, out-of-order writes, retention, corrupt restores, real empty feeds, gap stopping, unavailable storage, capture-time map/list filtering, preservation through live refresh, and exit to historical heatmaps.

Manual browser checks verified actual feed recording, IndexedDB persistence after reload, opening a saved frame, and playback. These checks are separate from the DOM contract harness. Device geolocation and third-party service availability have their own limitations documented in the main README.

## Portfolio demonstration

1. Open Live signals and expand Replay recordings.
2. Allow genuine live refreshes to create recordings. Manual refresh within a minute updates that minute's frame rather than creating duplicates.
3. Open a recording and show its timestamp, map/list count and capture-relative age.
4. Refresh the live source while the map/list remain on the selected frame.
5. Reload and show the recordings persisted. Export a JSON archive for reproducibility.
6. Explain gap handling, transaction boundaries and local-vs-server limitations.

Suggested resume addition: Implemented a persistent, gap-aware feed replay system with IndexedDB transactions, bounded retention, idempotent snapshot capture and deterministic map/list state, validated with fault and integration tests.
