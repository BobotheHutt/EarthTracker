# 🌐 Global Multi-Sensor Geophysical Observatory

A static, real-time earthquake and geophysical monitoring dashboard (vanilla ES modules, Web Worker, Leaflet, Chart.js), hosted on GitHub Pages at earthtracker.net. All data is fetched directly by the browser from public APIs; one optional component (the cloud anomaly log) depends on a separate Cloudflare Worker.

## Features
* **Unified map:** USGS earthquakes (M1.0+) merged with EMSC events (M2.0+, de-duplicated), P/S wave rings for fresh events, tectonic plate boundaries (PB2002), 40 active NOAA DART tsunami buoy locations, a day/night terminator, and (off by default) USGS ground magnetometers.
* **Detection worker (`js/worker/`):** runs off the main thread: STA/LTA on a live GSN seismogram, swarm clustering (>=4 events within 25 km in 3 h), major-quake flags, and per-region scoring. Each sensor class (waveform, quake catalog, magnetometer) counts once per region; "Regional Coincidence" needs 65+ points from at least two classes.
* **Live feed:** EMSC/SeismicPortal WebSocket pushes plus 60-second REST polling. Feeds fail independently; the status badge names any feed that is down.
* **Seismogram:** EarthScope FDSN dataselect (miniSEED, decoded in `js/feeds/miniseed.js`) for IU.ANMO / IU.COR / IU.HRV BHZ, last 10 minutes.
* **Space weather:** NOAA SWPC Kp, GOES X-ray flux, DSCOVR solar wind (used to suppress magnetometer detections during storms).
* **Cloud anomaly log:** reads `https://api.earthtracker.net/`, served by the Cloudflare Worker in `worker/` (cron every 5 min, state in KV). Shows "unavailable" if the endpoint is down.
* **Experimental (off by default):** magnetometer map layer and magnetometer spike detection.
* **Security:** Content-Security-Policy meta tag; Leaflet and Chart.js pinned with SRI hashes; all external text is HTML-escaped.

## Project structure
```text
├── index.html, favicon.svg, favicon.ico, CNAME, ROADMAP.md
├── css/        base, map-controls, modal, inspector
├── worker/     Cloudflare Worker (index.js, wrangler.toml)
└── js/
    ├── app.js, config.js, util.js, info-guide.js
    ├── feeds/   seismic-feeds, space-mag-feeds, dart-stations, live-stream, cloud-log, miniseed
    ├── map/     map-core, map-layers
    ├── ui/      charts, controls, event-list
    ├── info/    map-topics, sensor-topics, event-inspector
    └── worker/  detection-worker, regions
```
(`data/events.json` is an unused placeholder for future precomputed data; see `ROADMAP.md`.)

## Cache-busting (read before deploying changes)
All CSS/JS is versioned with `APP_VERSION` in `index.html` (an import map appends `?v=<version>` to every module, so browsers re-download files only when the version changes). **Bump `APP_VERSION` whenever you change any file**, for example `20261129b`. If you forget, visitors can see stale files for up to ~10 minutes.

## Deploying the Worker
`cd worker && npx wrangler deploy` (set the KV namespace id in `wrangler.toml` first), or paste `worker/index.js` into the dashboard editor. The dashboard needs the cron trigger `*/5 * * * *`, a KV binding named `ANOMALY_KV`, and the custom domain `api.earthtracker.net`.

## Caveats
* Magnetometer "spikes" are only drift over the last hour relative to the network median; there is no established scientific link to earthquake prediction. Treat as experimental.
* The coincidence score is a heuristic, not a forecast.

## Data sources
USGS (earthquakes, geomagnetism), EMSC/SeismicPortal, EarthScope (GSN waveforms), NOAA SWPC & NDBC, Peter Bird / Fraxen (PB2002).

> **Disclaimer:** For informational and educational use only. Not an official earthquake early warning or tsunami alert system.
