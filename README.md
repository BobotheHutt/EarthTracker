# EarthTracker

**[earthtracker.net](https://earthtracker.net)**: live earthquakes, volcanoes, tsunami buoys, tide gauges, ground sensors and space weather on one free map.

Each of these normally lives on a different agency's website. EarthTracker puts them side by side, so you can see whether something is a one-off or part of a pattern.

> **Not a warning system.** EarthTracker is for information and education only. Its own analysis is for exploring, not for safety decisions, and nobody can predict earthquakes. For warnings, follow [tsunami.gov](https://www.tsunami.gov/), USGS and your local emergency services.

## What it does

- **Live:** earthquakes from the last 24 hours, from USGS, EMSC and 12 national networks, with duplicates merged. Swarms, aftershock sequences and places busier than normal are outlined.
- **History:** every magnitude 4+ earthquake in the USGS catalogue since 1900, more than half a million.
- **Research:** 13 ways to read that record. The ones that test an idea, such as "overdue" faults or full moons, show how it held up, including the ones that failed.
- **Tsunamis:** official messages, live deep-ocean buoys and coastal tide gauges, with our own experimental wave checks.
- **Volcanoes:** which are erupting, and official alert levels for the US, New Zealand, Japan and Indonesia.
- **Sensors:** a live seismogram, magnetometers, solar wind, solar X-rays and the Kp index.

Official data is shown as the agencies publish it. Anything we work out ourselves is labelled. There are no accounts, and your location and settings stay in your browser.

## Run it locally

There is nothing to install or build. You need Python (or any static web server) and an internet connection.

```bash
python3 -m http.server
```

Then open <http://localhost:8000>. The footer shows "dev (unbuilt)".

## Tests

These need Node.js 22 and no packages.

```bash
for f in tools/test-*.mjs; do node "$f" || echo "FAILED $f"; done
```

`test-worker.mjs` needs saved NOAA buoy files that aren't in the repo, so it fails on a fresh copy.

## How it's built

Plain HTML, CSS and JavaScript on GitHub Pages, with Leaflet and Chart.js. The browser reads most data straight from the agencies. A small Cloudflare Worker passes along the sources browsers can't read, and GitHub Actions do the heavier work and publish small files.

Every push to `main` deploys the site. The Cloudflare Worker is deployed separately.

- [CLAUDE.md](CLAUDE.md): methods, design, file map and setup
- [Methods and results](docs/methods-and-results.md): the full methods, test figures and what was tried and dropped
- [ROADMAP.md](ROADMAP.md): principles and ideas

## Data sources

- **Earthquakes:** USGS, EMSC, INGV (Italy), Icelandic Met Office, GeoNet (New Zealand), RéNaSS (France), Swiss Seismological Service, KNMI (Netherlands), British Geological Survey, Natural Resources Canada, JMA (Japan), National Observatory of Athens, SSN (Mexico), National Center for Seismology (India)
- **Tsunamis and sea level:** NOAA (warning centres and DART buoys), JMA, BMKG (Indonesia), IOC Sea Level Station Monitoring Facility, NASA JPL GUARDIAN
- **Volcanoes:** Smithsonian Global Volcanism Program, USGS, GeoNet, JMA, PVMBG (Indonesia)
- **Ground and space:** EarthScope, USGS Geomagnetism, INTERMAGNET (via the British Geological Survey), NOAA Space Weather Prediction Center, GFZ Potsdam
- **Maps:** Esri, OpenStreetMap, NOAA ETOPO 2022, plate boundaries by Peter Bird (PB2002), GeoNames (CC BY 4.0)
