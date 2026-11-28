# 🌐 Global Multi-Sensor Geophysical Observatory

A static, real-time earthquake and geophysical monitoring dashboard (vanilla ES modules, Web Worker, Leaflet, Chart.js), hosted on GitHub Pages at earthtracker.net. All data is fetched directly by the browser from public APIs; one optional component (the cloud anomaly log) depends on a separate Cloudflare Worker.

## Features
* **Unified map:** USGS earthquakes (M1.0+) merged with EMSC events (M2.0+, de-duplicated), P/S wave rings for fresh events, tectonic plate boundaries (PB2002), a hand-picked set of NOAA DART buoy locations, USGS ground magnetometers and a day/night terminator.
* **Detection worker (`js/worker/`):** runs off the main thread: STA/LTA on a live GSN seismogram, spatial swarm clustering (≥4 events within 25 km in 3 h), and per-region coincidence scoring.
* **Live feed:** EMSC/SeismicPortal WebSocket pushes plus 60-second REST polling.
* **Seismogram:** EarthScope FDSN dataselect (miniSEED, decoded in `js/feeds/miniseed.js`) for IU.ANMO / IU.COR / IU.HRV BHZ, last 10 minutes.
* **Space weather:** NOAA SWPC Kp, GOES X-ray flux, DSCOVR solar wind speed.
* **Cloud anomaly log:** reads `https://api.earthtracker.net/` (Cloudflare Worker + KV, source not in this repo). Shows "unavailable" if the endpoint is down.

## Project structure
```text
├── index.html, favicon.svg, favicon.ico, CNAME
├── css/        base, map-controls, modal, inspector
└── js/
    ├── app.js, config.js, util.js, info-guide.js
    ├── feeds/   seismic-feeds, space-mag-feeds, live-stream, cloud-log, miniseed
    ├── map/     map-core, map-layers
    ├── ui/      charts, controls, event-list
    ├── info/    map-topics, sensor-topics, event-inspector
    └── worker/  detection-worker, regions
```
(`data/events.json` is currently an unused placeholder.)

## Caveats
* Magnetometer "spikes" are only drift over the last hour relative to the network median; there is no established scientific link to earthquake prediction. Treat as experimental.
* The coincidence score is a heuristic, not a forecast.

## Data sources
USGS (earthquakes, geomagnetism), EMSC/SeismicPortal, EarthScope (GSN waveforms), NOAA SWPC & NDBC, Peter Bird / Fraxen (PB2002).

> **Disclaimer:** For informational and educational use only. Not an official earthquake early warning or tsunami alert system.
