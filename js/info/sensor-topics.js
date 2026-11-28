const wikiBase = Array.of('https:/', 'en.wikipedia.org', 'wiki').join('/');

export const SENSOR_TOPICS = {
  detectorStatus: {
    title: "Detector Status & Regional Coincidence",
    summary: "Scores anomalies by tectonic region so sensors only combine when they occur in the same physical zone. Under 35 pts shows NOMINAL (green), 35–64 pts shows ELEVATED REGIONAL ACTIVITY (yellow), and 65+ pts shows REGIONAL COINCIDENCE (yellow).",
    whyItMatters: "Prevents unrelated events on opposite sides of the planet from triggering false combined alerts.",
    wikiUrl: `${wikiBase}/Sensor_fusion`
  },
  staLta: {
    title: "GSN Waveform STA/LTA Ratio",
    summary: "Short-Term Average / Long-Term Average compares sudden ground vibration against background noise using a fixed ring buffer.",
    whyItMatters: "Standard trigger algorithm used by seismic networks to detect wave arrivals in raw data.",
    wikiUrl: `${wikiBase}/Seismometer`
  },
  solarWind: {
    title: "DSCOVR Solar Wind Speed (km/s)",
    summary: "Measures charged plasma speed streaming past NASA/NOAA's DSCOVR spacecraft. Speeds above 550 km/s can trigger geomagnetic storms.",
    whyItMatters: "Allows the detector to filter out space-weather magnetic spikes.",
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
    summary: "Powered by a serverless Cloudflare Worker running every 5 minutes in the cloud and saving detected swarms or major quakes into Cloudflare KV storage.",
    whyItMatters: "Captures regional anomalies around the clock even while your browser tab is closed.",
    wikiUrl: `${wikiBase}/Serverless_computing`
  },
  liveSeismogram: {
    title: "Live GSN Broadband Seismogram",
    summary: "Displays demeaned vertical-component ground velocity counts from the Global Seismographic Network (GSN).",
    whyItMatters: "Lets you visually inspect raw seismic wave motion.",
    wikiUrl: `${wikiBase}/Seismogram`
  },
  correlation: {
    title: "Multi-Sensor Anomaly Detector",
    summary: "Scans GSN waveforms, M1.0+ micro-quake clustering, multi-station magnetic differentials, and NOAA space weather inside a background Web Worker.",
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
    summary: "Tracks hourly global M1.0+ earthquake counts and peak magnitudes over the past 24 hours.",
    whyItMatters: "Shows whether global seismic energy release is steady or spiking.",
    wikiUrl: `${wikiBase}/Moment_magnitude_scale`
  },
  emChart: {
    title: "Geomagnetic & Ionospheric Telemetry",
    summary: "Plots live magnetic field variations (nT) alongside the GOES Solar Ionospheric Index.",
    whyItMatters: "Compares ground magnetic fluctuations directly against solar radiation.",
    wikiUrl: `${wikiBase}/Earth%27s_magnetic_field`
  }
};
