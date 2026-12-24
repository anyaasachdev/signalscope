# SignalScope design notes

SignalScope maps Parks on the Air observations relative to an operating station, filters bands and modes, displays collected history, and saves contact cards locally.

## Current interface

Live signals is the first page: the map, filters and signal list open together, and the other tools sit in tabs beside it.

The same code-native ham transceiver appears throughout the site. It has a 14.074 frequency display, tuning dial, controls, wired microphone, small face and feet. The radio remains an accessible button for the live park-trip explorer.

Main tabs stay in fixed positions, retain ARIA selection and keyboard behavior, and use a separate desktop row or two phone rows rather than shrinking labels. Bottom previous/next controls also retain visible names. `theme.css` supplies shared colours, control borders and typography after the base/layout styles. Schoolbell is reserved for headings and signs; controls use locally hosted Nunito and data/callsigns use monospace. The locally hosted Baloo 2 wordmark keeps its individual letter placement and navy/berry split.

## Signal tools

Filters span both the map and the signal list, reflecting their shared behavior. Search, band and mode have wide labelled controls. Distance/source/age expand separately. Active filter buttons can clear one constraint; Clear filters resets the full set and is disabled when no reset is needed. Mobile filters use a native drawer. Explicit Map/List controls keep either view reachable without scrolling through the other, and preserve the filters. Park-map and house-map actions select Map explicitly.

Replay is a compact utility beside the heading, with a native disclosure for its full controls and Escape/outside dismissal. Its persistence, immutable frame selection, source validation and gap handling are documented in [REPLAY.md](REPLAY.md). The source feed continues refreshing while a replay frame is selected.

POTA park trips are a separate view. Their destinations come from actual, fresh POTA references and timestamps. A stop updates in place and is explicitly inactive if it disappears from the qualifying feed. The trip's bands open filtered map results; callsigns open an editable contact form. No contact is automatically marked worked.

## Assets and provenance

- `site/assets/radio-mascot.svg`: shared original code-native ham transceiver, face and microphone. Parachute is an inline SVG in index.html.
- `site/assets/flat-cloud.svg`: original code-native animated cloud.
- `radio-neighborhood-flat.svg`, `radio-flat.svg` and `radio-wordmark-blob.svg`: retained unused prototypes.
- Baloo 2: SIL OFL 1.1, license in `site/licenses/baloo2-OFL.txt`. Schoolbell: Apache 2.0, license in `site/licenses/schoolbell-LICENSE.txt`. Nunito: SIL OFL 1.1, license in `site/licenses/nunito-OFL.txt`.
- A previous prototype adapted Kedhareswer Naidu's Folder Tab Portfolio. Its SVG alphabet and template stylesheet are not loaded. Its MIT license remains in `site/licenses/folder-tab-portfolio.txt`.
- Leaflet, OpenStreetMap, Chart.js, POTA, NOAA and Wikimedia are separate dependencies/data sources.

## Engineering and evidence

The app has an indexed SQLite archive API with keyset pagination, bounded source-attempt monitoring and reproducible local performance measurements. [ARCHIVE.md](ARCHIVE.md) explains the data contracts, browser-origin behavior and measured limits.

A historical CW activity classifier is trained on twelve real RBN archive days with per-window receiver-coverage checks, chronological regularization selection, two untouched evaluation days, a band/time baseline and browser/scikit-learn inference parity. Its target is network reporting activity, not station-specific propagation or POTA activations. The original POTA model remains coverage-gated. See [HISTORICAL_ML.md](HISTORICAL_ML.md) for results and reproduction.

Automated tests cover geography, validation, station selection, shared map/list filters, contacts, independent source failures, coverage gaps, replay storage, API behavior and historical-model contracts. Browser checks cover desktop/phone layouts, combined and individually cleared filters, navigation, model controls, native forms/dialogs, actual park handoffs. Device-location success is covered with fixtures; browser/system permission behavior remains environment-dependent.

## Current refinement

About includes eight actionable feature descriptions, purpose and use cases for hunters and passive explorers, five engineering explanations, dynamic evidence from the real model artifact, and comparisons linked to original-source descriptions of POTACAT, Ham2K PoLo and W0ARR's POTA statistics. It makes no first-or-only claim.
