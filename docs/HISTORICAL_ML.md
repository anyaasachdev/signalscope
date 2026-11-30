# Historical CW activity model

The original POTA model remains coverage-gated. As checked during this work it had only 153 deduplicated observations and six successful collector samples, spanning around 26 hours with large gaps. This is insufficient to label seven days of quiet periods. Do not synthesize missing negative examples or relabel RBN observations as POTA activations.

A separate model now works from historical Reverse Beacon Network data. The RBN publishes daily CSV ZIP archives for study and analysis at https://www.reversebeacon.net/raw_data/ . POTA documentation separately describes a spot-history Discord channel; that is not equivalent to an ingested, coverage-verified historical dataset for this model.

## Reproduce

Use the project environment with `requests`, `numpy` (installed through scikit-learn), pandas and scikit-learn:

```sh
.venv/bin/python model/train_rbn.py --end 2026-11-27 --days 12
npm test
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
```

With no end date, the script selects twelve complete days ending three days before the current UTC day. The scheduled training workflow now runs it after the existing POTA trainer. This workflow configuration has not been deployed or triggered by this local session.

Downloads are cached in the ignored `.cache/rbn/` directory. Compact reproducible aggregates are saved in `data/rbn/`. No raw public callsigns are included in the aggregate or browser model. Archive URLs, SHA-256 checksums and coverage checks are included in each aggregate. The JSON model and evaluation are saved to `site/data/rbn-model.json` and `model/rbn-results.json`. The browser performs inference locally from exported coefficients in `site/rbn-model.js`.

## Target and scope

The binary target is at least ten distinct CW transmitting callsigns reported by North American RBN receivers during a half-hour. Repeated receiver reports of the same transmitting callsign count only once in that band's window. The nine bands are 160m, 80m, 40m, 30m, 20m, 17m, 15m, 12m and 10m.

The estimate describes activity across a receiving network, not station-specific reception, propagation, a contact-success probability or POTA park activity. Receiver coverage, operator behavior, contests and season can all change the distribution. Twelve days is an initial evaluation, not a broad seasonal validation. The UI withholds stale models after 21 days and withholds predictions if the model fails to beat its baseline.

## Coverage and leakage controls

Each accepted daily archive must span 00:00 through 23:00 UTC and contain reports in at least 1,400 distinct minutes. Every half-hour must additionally have CW observations from at least three North American receivers across at least 25 distinct minutes. Global reports alone cannot establish North American receiver coverage. Only then can an empty band/window receive a quiet label.

Model inputs are band, UTC time-of-day harmonics, weekend and band/time interactions. These inputs are known before a target half-hour. There is no target SNR, target count, future weather or other label-derived feature.

The split is chronological: the first eight days form training, the next two days select regularization strength from C={0.1,1,10}, and the final two days remain held out. The selected model is refit on the first ten days only. A smoothed empirical band-and-half-hour activity rate is fit to the same first ten days and compared on the same holdout.

## Measured evaluation

Archives cover November 16–27, 2026. Training/refit uses November 16–25; November 24–25 is the regularization-validation interval. Held-out evaluation uses November 26–27.

| Measurement | Model | Band-and-time baseline |
| --- | ---: | ---: |
| Brier score, lower is better | 0.07544 | 0.07987 |
| Accuracy | 89.00% | 88.54% |
| Precision | 0.9089 | 0.8914 |
| Recall | 0.9072 | 0.9207 |

The importer scanned 8,266,728 actual reports. The model has 4,320 refit rows and 864 held-out rows. This improves Brier score by approximately 5.5% relative to baseline, with a small accuracy gain. It does not beat the baseline on every metric. Counts and metrics can be regenerated from the linked daily archives; the complete results and source checksums are in the model artifact.

Tests verify de-duplication, receiver-coverage failure, UTC windows, feature shape, coefficient validation and agreement between browser inference and scikit-learn predictions on actual exported probes. The existing POTA model tests continue to check its independent collection gate.

## Interface

Field guide includes a Historical CW model panel with the prediction target, next UTC half-hour, estimates rounded to five percentage points, with extremes shown as <5% and >95%, source link and expandable evaluation. Its band buttons open the existing Bands workspace with that band selected. The separate POTA activity prediction panel keeps its original collection/coverage gate. Neither model fills gaps in the Activity chart or live map.
