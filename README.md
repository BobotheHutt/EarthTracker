# 🌐 Global Multi-Sensor Geophysical Observatory

A static, real-time earthquake and geophysical monitoring dashboard (vanilla ES modules, Web Worker, Leaflet, Chart.js), hosted on GitHub Pages at earthtracker.net. All data is fetched directly by the browser from public APIs; one optional component (the cloud anomaly log) depends on a separate Cloudflare Worker.

## Features
* **Unified map:** a square map that shows the whole world and wraps around (drag sideways and the data continues; each event is drawn once, at the copy nearest the middle of the view). Layout: map and feed side by side on wide screens, stacked on phones.
* **Unified map (layers):** USGS earthquakes (M1.0+) merged with EMSC events (M2.0+) and New Zealand GeoNet quakes (M1.0+), de-duplicated, P/S wave rings for fresh events, tectonic plate boundaries (PB2002), 40 active NOAA DART tsunami buoy locations, a day/night terminator, and (off by default) magnetometers: 8 live USGS stations plus about 80 INTERMAGNET observatories worldwide (republished every 15 min by `.github/workflows/magnetometers.yml` to the `data-magnetometers` branch; spike line 15 nT, 50 nT above 55° latitude).
* **Detection worker (`js/worker/`):** runs off the main thread: STA/LTA on a live GSN seismogram, **hot zones** (4+ quakes of any size within 25 km in 3 h, purple rings), **swarms** (3+ M4.0+ quakes within 75 km in 24 h, pink rings), major-quake flags, and per-region scoring. Thresholds live in `js/config.js`. Each sensor class (waveform, quake catalog, magnetometer) counts once per region; "Regional Coincidence" needs 65+ points from at least two classes.
* **Live feed:** EMSC/SeismicPortal WebSocket pushes plus 60-second REST polling. Feeds fail independently; the status badge names any feed that is down.
* **Seismogram:** EarthScope FDSN dataselect (miniSEED, decoded in `js/feeds/miniseed.js`) for IU.ANMO / IU.COR / IU.HRV BHZ, last 10 minutes.
* **Space weather:** NOAA SWPC Kp, GOES X-ray flux, DSCOVR solar wind (used to suppress magnetometer detections during storms).
* **Notable Events (24h):** reads `https://api.earthtracker.net/`, served by the Cloudflare Worker in `worker/` (cron every 5 min, state in KV): hot zones, swarms and M5.5+ quakes. The Worker is deployed separately (paste `worker/index.js` into the dashboard editor); changes to it do not go out with the site.
* **Map tools (off by default, top right of the map):** Heat (quake density heatmap), Ruler (click points; km and miles; Esc to stop), and a quake-card button that draws 50/100/250/500 km distance rings. Clear removes the ruler and rings.
* **Resizable map (desktop):** drag the divider between the map and the feed, the bar under the map, or the corner grip; the feed card stretches to match. Double-click resets. Saved in the browser (`earthtracker.mapsize`).
* **Live tsunami-buoy readings:** click a DART buoy for NOAA's latest water-height reading and a 12-hour tide-corrected chart. `js/analysis/tide.js` fits a harmonic tide model (13 constituents + a slow drift, robust least squares) to each buoy's own ~40-day history, removes the local mean, and sets each buoy's threshold from its own quiet history; `js/analysis/tsunami-context.js` gates 'possible tsunami' on a large shallow quake's travel-time window; NOAA's event mode (1-minute / 15-second data) is shown as the official signal, with its own waveform chart (quake time and expected arrival band marked). A calibration attempt on the Nov 30 M7.4 (arrival onsets from threshold and energy methods) was inconclusive because the tsunami was only 3-6 cm, so the arrival window is not tuned to observations yet (it comes from the depth model). The files come through the Worker's `/dart/<id>` relay (NOAA's server sends no CORS header). Experimental and not a warning system.
* **All buoy dots from one file:** `.github/workflows/buoys.yml` runs `tools/build-buoys.mjs` about every 5 minutes on GitHub's machines. It downloads every DART file from NOAA, runs the same tide analysis as the buoy card, and force-publishes one small `buoys.json` to the `data` branch (a single commit, so `main` history stays clean). The page reads it from `raw.githubusercontent.com` (`js/feeds/dart-data.js`), so every dot has a real colour without clicking. If the file is missing or older than 2 hours the page falls back to loading buoys one at a time through the Worker relay. The fast-recording (event mode) chart still comes from the relay when a card is opened.
* **Worker fast lane:** `buoys.json` also carries a compact tide model per buoy. While an M6.5+ shallow quake could be reaching buoys (or NOAA has one in event mode), the Worker (cron every minute) re-checks only those buoys (max 8) from the newest lines of NOAA's file using that model, and serves the result at `/buoys-live` (stored in KV only when something changes). The page overlays it on the 5-minute file. Checked against the full analysis: 92% same status, 3 misses and 12 extra flags in 195 borderline cases; about 0.2 ms of analysis per buoy. `node tools/test-worker.mjs` re-runs the check. The Worker file is a single pasted file, so its helpers are copies of `js/analysis/tide.js` (keep them in step).
* **Volcanoes:** the Volcanoes chip shows volcanoes that are erupting (Smithsonian GVP) and ones a US observatory has raised above normal (USGS HANS: yellow, orange or red), as triangles with a status card; every Holocene volcano is an optional grey background layer (off by default). GVP sends no CORS header, so `.github/workflows/volcanoes.yml` runs `tools/build-volcanoes.mjs` every 6 hours and publishes `volcanoes.json` to the `data-volcanoes` branch; USGS alert levels are read live from the browser (`js/feeds/volcano-data.js`, `js/map/volcano-layer.js`). Triangles sit in their own pane just under the quake dots so quakes stay clickable.
* **Coastal sea-level gauges:** an optional layer in the Tsunami chip. `.github/workflows/gauges.yml` runs `tools/build-gauges.mjs` every 15 minutes: it reads the newest hours from about 900 fast IOC Sea Level Station Monitoring Facility tide gauges (about 160 slower ones are shown only as 'alive'), runs `js/analysis/gauge-detect.js` and publishes `gauges.json` (plus a daily `gauge-ref.json` of what is normal for each gauge) to the `data-gauges` branch. The detector removes the tide (2-hour quadratic fit), counts a wave only if it beats 15 cm, 8x the gauge's wobble and 2x its biggest wave of the previous day, pools agreeing gauges within 300 km (4 points to confirm), and with a qualifying quake in play requires the wave to arrive no earlier than the sea-route model allows. Backtested on four tsunamis (Kamchatka 2025, Noto 2024, Kermadec 2021, South Sandwich 2021) and four ordinary days: about 170 gauges flagged on the tsunami days, about one per ordinary day. A lone gauge never confirms by itself. Experimental, raw data, not a warning. `node tools/test-gauges.mjs` checks the detector on made-up data.
* **Layer chips:** the map has one chip per kind of data (Quakes, Tsunami, Magnetics, Sun), each with an icon, a check and a name (`js/ui/layer-groups.js`). The check shows or hides the whole group (three states: all, some, none) and remembers what was on inside; the name opens the individual switches with their (i) help. Experimental or opt-in items (magnetometer spike detection, the GUARDIAN link) never count toward the check and are never switched on by it; spike detection also always starts off. Choices are remembered in the browser (`localStorage`, nothing sent anywhere). Adding a group (volcanoes are planned, icon already drawn) is one entry in `GROUPS`.
* **NASA GUARDIAN link (off by default):** a switch in the Tsunami layer chip that adds a link to NASA JPL's GUARDIAN ionosphere map on cards for M6.5+ shallow quakes and the buoys they affect (`js/info/guardian.js`). We only link to it; its data is not read.
* **Tsunami arrival band (estimate):** after an M6.5+ quake at 100 km depth or less, two faint pink dashed lines mark the estimated wave front for 36 hours (`js/map/tsunami-layer.js`). They follow sea routes: `js/analysis/travel-time.js` runs a shortest-path search over NOAA ETOPO 2022 ocean depth (`data/bathy.bin`, 0.5 degree cells, 1 byte each, public domain) with wave speed sqrt(g x depth), so fronts bend around land and slow over shallows; the arrival window used for buoys is 7% early to 12% late around that time. The depth file is fetched only when a qualifying quake exists; until then (or if it fails) plain 630-850 km/h circles are used. Buoys the front is at get a pink outline. Drawn faint and labelled as an estimate (0.5 degree grid: fine for open ocean, rough near coasts; no wave height). Toggle: the Tsunami chip.
* **Magnitude colors:** one scale (purple < M2.5, blue M2.5-3.9, orange M4.0-4.9, red M5.0+) shared by map dots, feed numbers and quake cards (`magColor` in `js/util.js`).
* **Set location (📍, top of the page):** quick-pick places grouped by UTC offset, a US ZIP code, or the device location. Saved in the browser's local storage only (`earthtracker.home`); ZIP lookups use `data/us-zip.txt` (GeoNames, CC BY 4.0) on the device, so nothing is sent anywhere. Quake cards show the distance from home.
* **Experimental (off by default):** magnetometer map layer and magnetometer spike detection.
* **Security:** Content-Security-Policy meta tag; Leaflet and Chart.js pinned with SRI hashes; all external text is HTML-escaped.

## Project structure
```text
├── index.html, favicon.svg, favicon.ico, CNAME, ROADMAP.md
├── data/       us-zip.txt (ZIP -> lat/lon, from GeoNames)
├── tools/stamp.mjs, .github/workflows/pages.yml   (build + deploy)
├── css/        base, map-controls, modal, inspector
├── worker/     Cloudflare Worker (index.js, wrangler.toml)
└── js/
    ├── app.js, config.js, util.js, info-guide.js
    ├── feeds/   seismic-feeds, space-mag-feeds, dart-stations, live-stream, cloud-log, miniseed
    ├── map/     map-core, map-layers, map-tools, wrap
    ├── ui/      charts, controls, event-list, location, places, resizer
    ├── info/    map-topics, sensor-topics, quake-card
    └── worker/  detection-worker, regions
```
(`data/events.json` is an unused placeholder for future precomputed data; see `ROADMAP.md`.)

## Deployment (automatic)
Every push to `main` runs `.github/workflows/pages.yml`, which runs `tools/stamp.mjs`: it copies the site into `_site/`, bumps `version.json` (patch 0-9, then minor 0-99, then major; committed back by the workflow with `[skip ci]`), stamps that version into the page (shown in the footer) and and generates an import map that gives every JS file a `?v=<version>` URL,, so browsers re-download files exactly when they change. Nothing needs bumping by hand and new files are picked up automatically.

One-time setup: **repo Settings → Pages → Build and deployment → Source: GitHub Actions** (the custom domain `earthtracker.net` stays configured there). If Source is still "Deploy from a branch", GitHub's built-in deploy runs after ours and overwrites it with the unstamped files.

Local preview: `python3 -m http.server` in the repo root works unbuilt (the footer shows "dev (unbuilt)"). To test the built version: `node tools/stamp.mjs && cd _site && python3 -m http.server`.

## Deploying the Worker
`cd worker && npx wrangler deploy` (set the KV namespace id in `wrangler.toml` first), or paste `worker/index.js` into the dashboard editor. The dashboard needs the cron trigger `*/5 * * * *`, a KV binding named `ANOMALY_KV`, and the custom domain `api.earthtracker.net`.

## Caveats
* Magnetometer "spikes" are only drift over the last hour relative to the network median; there is no established scientific link to earthquake prediction. Treat as experimental.
* The coincidence score is a heuristic, not a forecast.

## Data sources
USGS (earthquakes, geomagnetism, US volcano alerts), EMSC/SeismicPortal, GeoNet (NZ quakes and volcano alerts), EarthScope (GSN waveforms), IOC Sea Level Station Monitoring Facility (tide gauges), NOAA SWPC & NDBC, Peter Bird / Fraxen (PB2002).

> **Disclaimer:** For informational and educational use only. Not an official earthquake early warning or tsunami alert system.
