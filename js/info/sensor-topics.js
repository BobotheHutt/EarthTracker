const wikiBase = Array.of('https:/', 'en.wikipedia.org', 'wiki').join('/');

export const SENSOR_TOPICS = {
  detectorStatus: {
    title: "Detector Status & Regional Coincidence",
    summary: "Scores anomalies by tectonic region so sensors only combine in the same zone. Each sensor class (waveform trigger, quake catalog, magnetometer) counts once per region. Under 35 pts is NOMINAL (green), 35+ is ELEVATED REGIONAL ACTIVITY, and 65+ with at least two different sensor classes is REGIONAL COINCIDENCE (both yellow).",
    whyItMatters: "Prevents unrelated events on opposite sides of the planet from triggering false combined alerts.",
    wikiUrl: `${wikiBase}/Sensor_fusion`
  },
  staLta: {
    title: "GSN Waveform STA/LTA Ratio",
    summary: "Short-Term Average / Long-Term Average compares the last 10 seconds of ground shaking with the 10-minute average on one GSN station (IU.ANMO, falling back to IU.COR or IU.HRV). A ratio of 3.2+ counts as a trigger. This single-station reading is noisy; a trigger is not a confirmed quake.",
    whyItMatters: "Standard trigger algorithm used by seismic networks to detect wave arrivals in raw data.",
    wikiUrl: `${wikiBase}/Seismometer`
  },
  solarWind: {
    title: "DSCOVR Solar Wind Speed (km/s)",
    summary: "Measures charged plasma speed streaming past the DSCOVR spacecraft (NOAA SWPC feed). Speeds above 550 km/s are treated as stormy and suppress magnetometer detections.",
    whyItMatters: "Lets the detector discount magnetic readings that are caused by space weather rather than the ground.",
    wikiUrl: `${wikiBase}/Solar_wind`
  },
  activeDetections: {
    title: "Active Detections Breakdown",
    summary: "Lists the individual regional anomalies currently contributing points to your Detector Status score.",
    whyItMatters: "Shows immediately which sensors triggered an alert.",
    wikiUrl: `${wikiBase}/Anomaly_detection`
  },
  cloudLog: {
    title: "24/7 Cloud Worker Anomaly Log",
    summary: "A Cloudflare Worker scans USGS every 5 minutes and records swarms (4+ quakes within 25 km in 3 hours) and M5.5+ quakes in Cloudflare KV storage. This site just reads the saved log.",
    whyItMatters: "Captures regional anomalies around the clock even while your browser tab is closed.",
    wikiUrl: `${wikiBase}/Serverless_computing`
  },
  liveSeismogram: {
    title: "Live GSN Broadband Seismogram",
    summary: "Shows the last 10 minutes of vertical ground velocity (raw counts, mean removed) from a Global Seismographic Network station via EarthScope. Data lags real time by about a minute.",
    whyItMatters: "Lets you visually inspect raw seismic wave motion.",
    wikiUrl: `${wikiBase}/Seismogram`
  },
  correlation: {
    title: "Multi-Sensor Anomaly Detector",
    summary: "Runs in a background Web Worker: GSN waveform triggers, quake swarm clustering and major quakes, optional magnetometer spikes (experimental, off by default), and NOAA space weather as a filter.",
    whyItMatters: "Combines independent physical domains while keeping the UI fast and crash-free.",
    wikiUrl: `${wikiBase}/Earthquake_prediction`
  },
  kp: {
    title: "NOAA Planetary Kp-Index",
    summary: "A 0–9 scale measuring global geomagnetic storm activity caused by solar wind.",
    whyItMatters: "Values of 5+ indicate a geomagnetic storm.",
    wikiUrl: `${wikiBase}/Geomagnetic_storm`
  },
  xray: {
    title: "GOES Solar X-Ray Flux",
    summary: "Measures real-time solar X-ray output in Watts per square meter (W/m²).",
    whyItMatters: "Sudden spikes indicate M-class or X-class solar flares.",
    wikiUrl: `${wikiBase}/Solar_flare`
  },
  seismicChart: {
    title: "Global Seismic Activity (24-Hour Rate & Peak)",
    summary: "Hourly counts and peak magnitude over the past 24 hours. Note the catalog is uneven: M1.0+ events are only complete for the US, so counts reflect reporting coverage as well as activity.",
    whyItMatters: "Shows whether global seismic energy release is steady or spiking.",
    wikiUrl: `${wikiBase}/Moment_magnitude_scale`
  },
  emChart: {
    title: "Geomagnetic & Solar Telemetry",
    summary: "Plots the last hour of magnetic field change at the Newport, WA observatory (nT) alongside a log-scaled GOES solar X-ray flux index.",
    whyItMatters: "Compares ground magnetic fluctuations directly against solar radiation.",
    wikiUrl: `${wikiBase}/Earth%27s_magnetic_field`
  }
};
