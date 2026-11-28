# 🌐 Global Multi-Sensor Geophysical Observatory

A zero-backend, real-time geophysical monitoring dashboard and multi-sensor anomaly detector built with vanilla ES modules, Web Workers, Leaflet, and Chart.js.

## Features
* **Unified Global Map:** Combines USGS & EMSC earthquakes (M1.0+), expanding P/S seismic wave rings, tectonic plate boundaries (PB2002), NOAA DART seafloor pressure buoys, USGS ground magnetometers, and a real-time day/night solar terminator.
* **Background Web Worker (`js/worker/`):** Offloads STA/LTA waveform triggers, spatial micro-quake swarm clustering, and regional coincidence scoring onto a dedicated background thread using fixed-size `Float32Array` ring buffers.
* **Real-Time Event Streaming:** Connects to EMSC/SeismicPortal's WebSocket stream for instant event pushes alongside 60-second REST polling.
* **Interactive Encyclopedia & Event Inspector:** Includes built-in popout explanations with Wikipedia references for every sensor and a detailed USGS/EMSC event inspector.

## Project Structure
```text
├── index.html
├── css/
│   ├── base.css
│   ├── map-controls.css
│   ├── modal.css
│   └── inspector.css
└── js/
    ├── app.js
    ├── config.js
    ├── info-guide.js
    ├── feeds/
    ├── map/
    ├── ui/
    ├── info/
    └── worker/
```

## Data Sources & Disclaimer
* **Seismic:** U.S. Geological Survey (USGS), EMSC / SeismicPortal, EarthScope Consortium (IRIS GSN)
* **Geomagnetic & Space Weather:** USGS Geomagnetism Program, NOAA SWPC (GOES X-Ray, DSCOVR Solar Wind, Planetary Kp)
* **Oceanic & Tectonic:** NOAA NDBC DART Buoys, Peter Bird / Fraxen (PB2002)

> **Disclaimer:** For informational and educational use only. Not an official earthquake early warning or tsunami alert system.
