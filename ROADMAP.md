# Roadmap & Ideas

Ideas for taking the observatory beyond re-displaying catalogs. Nothing here is built yet.

## Principles
* **No social media or personal reports.** They can be wrong or abused.
* **Two tiers behind a toggle.** *Standard* = established seismology. *Experimental* = research signals, off by default, never changing the main status badge, each showing its own track record.
* **Let the data judge.** Experimental signals get scored against what actually happens; weights come from results, not guesses.
* **No slow-slip / GNSS.** Too slow to show here.

## Phase 1: Backtest first (no UI)
Replay each candidate signal over past data (USGS catalog + USGS geomagnetic archive go back years) and measure whether it led M4.5+/M5+ quakes in the same region more often than chance. Scoring unit: the 12 zones in `js/worker/regions.js`. Compare against shuffled-timing baselines (quakes happen somewhere daily, so naive hit rates are meaningless). Negative results are results.

Candidate signals:
1. **Geomagnetic ULF power**: USGS 1-second magnetometer data, band power / polarization (Hayakawa-style). Replaces the crude hourly-drift check.
2. **Catalog statistics per region**: b-value changes, rate spikes, unusual quiescence.
3. **Multi-station seismic coincidence**: STA/LTA on 30-50 open stations (EarthScope, GEOFON, Raspberry Shake public stations); flag 3+ stations triggering with consistent travel times and no matching catalog event yet ("unconfirmed event").

## Phase 2: Collectors + experimental toggle
* Scheduled **GitHub Actions** job (every ~5 min) does the heavy math and writes small JSON files into `data/`; the site reads them as static files. (The Cloudflare free tier's CPU limit is too small for waveform work.)
* "🧪 Experimental signals" toggle (off by default, remembered per browser) with its own panel and map layer, clearly labelled unvalidated.

## Phase 3: Probabilities + live scoreboard
* Per-region probability of an M5+ in the next 7 days from a catalog baseline (Omori/ETAS-style), adjusted by experimental signals, scored honestly.
* Nightly job publishes a public scoreboard: hit rate, false-alarm rate and skill vs chance per signal; "insufficient data" until enough events.

## Smaller quick wins
* **Aftershock forecast** after M5+ events (USGS aftershock forecasts / Omori decay).
* **Tsunami bulletins** from NWS / Pacific Tsunami Warning Center alert feeds beside the quake list.
* Show DART buoy readings (currently locations only).

## Known limits
* Open waveform data lags real time by about a minute; browsers/Workers cannot use SeedLink.
* Magnetometer, ionosphere and similar precursors are unproven; that is why they sit behind the experimental toggle.

## Volcanoes: built
Erupting/elevated and an optional all-volcanoes layer are live. Still open: ash advisories from the Volcanic Ash Advisory Centers, USGS alert levels for the other (monitored, normal-level) US volcanoes, and linking nearby quakes to a volcano's card.

## Coastal sea-level gauges: built (experimental)
About 900 IOC tide gauges are checked for tsunami-like waves every 15 minutes (see README). Still open: tune the thresholds on more past tsunamis and storm days, make a lone gauge able to confirm when its wave is huge, show the nearest gauge's status for the visitor's saved location, add the DART buoys' evidence to nearby gauges, learn which gauges are chronically noisy, and add the slower (15-60 minute) gauges as supporting evidence for large, long waves.
