# Roadmap & Ideas

Ideas for taking the observatory beyond re-displaying catalogs, and what has been built of them.

## Principles
* **No social media or personal reports.** They can be wrong or abused.
* **Two tiers.** *Standard* = established seismology. *Experimental* = research signals, clearly labelled, never changing the main status badge, each showing its own track record.
* **Let the data judge.** Every idea gets scored against what actually happened, with the numbers shown; weights come from results, not guesses. Negative results are results.
* **No slow-slip / GNSS.** Too slow to show here.

## Built
* **History (Dec 2026):** every USGS M4+ quake since 1900 on Cloudflare R2, drawn once a year, with a daily build of this year's quakes and the historical heat map.
* **Research views (Dec 2026), each with a backtest in `tools/backtest-*.mjs` and its result in the view:**
  * Works a little: Building up (busier than the place's own normal), Volcano unrest (quakes near a volcano against its own normal), Small vs large (the b-value map).
  * Works, runs high: Aftershocks (USGS's official aftershock forecasts, also on the quake card; first forecasts said 315 outcomes, 194 happened; close in California).
  * Too small to matter: Tides & full moons.
  * Didn't hold up: Overdue? (seismic gaps), Speeding up? (accelerating energy release), Magnetic spikes (the detector's own magnetometer rule, 2010-2025), ULF signals (nightly Z/H at 0.01 Hz, USGS 1-second data at Shumagin, Guam and San Juan, 2013-2026).
  * Facts only: Time-lapse, Cross-section, Energy over time.
  * Analysis tools: Analyze an area (magnitude over time, cumulative count with and without aftershocks, Gutenberg-Richter with Mc and b, depth histogram, Omori fit, CSV and GeoJSON download; below M4 straight from USGS).
* **GitHub Actions collectors:** buoys, tide gauges, volcanoes, magnetometers, hot-zone normals and the history build publish small files; the Worker starts them on time.
* **Official tsunami messages and volcano warnings** (NOAA, JMA, PVMBG) beside the quake list; **live DART buoy readings** with our own tide removal.

* **Research mode (Dec 2026):** its own button at the top right; a menu with tabs by subject (Explore, Quake patterns, Volcanoes, Signals), each view marked with how it held up, with a legend; a new view is one more item in its tab.
* **History size pills (Dec 2026):** M4+ to M7+, like Live's.

## Still open
* **More standard tools:** focal mechanisms (beach balls) on the map, ShakeMap and "Did You Feel It?" on quake cards, hazard and fault maps.
* **Multi-station seismic coincidence:** STA/LTA on 30-50 open stations; flag 3+ stations triggering with consistent travel times and no matching catalog event yet ("unconfirmed event").
* **Per-region probability of an M5+ in the next 7 days** from a catalog baseline (ETAS-style), with a public scoreboard: hit rate, false alarms and skill against chance.

## Known limits
* Open waveform data lags real time by about a minute; browsers/Workers cannot use SeedLink.
* Magnetometer, ionosphere and similar precursors are unproven; the Magnetic spikes view shows how the detector's own rule did.

## Volcanoes: built
Erupting/elevated, official warnings and an optional all-volcanoes layer are live, and Volcano unrest compares nearby quakes with each volcano's normal. Still open: ash advisories from the Volcanic Ash Advisory Centers and USGS alert levels for the other (monitored, normal-level) US volcanoes.

## Coastal sea-level gauges: built (experimental)
About 900 IOC tide gauges are checked for tsunami-like waves every 15 minutes (see CLAUDE.md). Still open: tune the thresholds on more past tsunamis and storm days, make a lone gauge able to confirm when its wave is huge, show the nearest gauge's status for the visitor's saved location, add the DART buoys' evidence to nearby gauges, learn which gauges are chronically noisy, and add the slower (15-60 minute) gauges as supporting evidence for large, long waves.
