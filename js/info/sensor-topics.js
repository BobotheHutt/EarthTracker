const wikiBase = Array.of('https:/', 'en.wikipedia.org', 'wiki').join('/');

export const SENSOR_TOPICS = {
  detectorStatus: {
    title: "Detector Status & Multi-Sensor Scoring",
    summary: "Combines live scores from four independent detectors: GSN Waveform STA/LTA spikes (+45 pts), Active Fault Swarms (+35 pts), Major M5.5+ Quakes (+35 pts), and Localized Magnetometer Differentials (+30 pts). Under 30 pts shows NOMINAL (green), 30–64 pts shows ELEVATED DETECTOR ACTIVITY (yellow), and 65+ pts shows MULTI-SENSOR ANOMALY DETECTED (yellow).",
    whyItMatters: "Gives an instant summary of whether multiple geophysical streams are spiking simultaneously.",
    wikiUrl: `${wikiBase}/Sensor_fusion`
  },
  staLta: {
    title: "GSN Waveform STA/LTA Ratio",
    summary: "Short-Term Average / Long-Term Average (STA/LTA) compares sudden ground vibration over the last few seconds against the background noise average. Ratios above 3.2 indicate a seismic wave arrival.",
    whyItMatters: "This is the standard trigger algorithm used by professional seismic networks to detect earthquakes directly from raw seismometer motion.",
    wikiUrl: `${wikiBase}/Seismometer`
  },
  solarWind: {
    title: "DSCOVR Solar Wind Speed (km/s)",
    summary: "Measures the speed of charged plasma streaming from the Sun past NASA/NOAA's DSCOVR spacecraft at Lagrange Point 1. Normal solar wind is 300–450 km/s; speeds above 550 km/s can trigger geomagnetic storms.",
    whyItMatters: "High-speed solar wind compresses Earth's magnetosphere, allowing the detector to filter out space-weather magnetic spikes.",
    wikiUrl: `${wikiBase}/Solar_wind`
  },
  activeDetections: {
    title: "Active Detections Breakdown",
    summary: "Lists the exact individual anomalies currently contributing points to your Detector Status score, such as active fault swarms, GSN waveform triggers, or localized magnetometer differentials.",
    whyItMatters: "Tells you immediately which sensors triggered an alert and whether solar activity is being filtered out.",
    wikiUrl: `${wikiBase}/Anomaly_detection`
  },
  liveSeismogram: {
    title: "Live GSN Broadband Seismogram",
    summary: "Displays demeaned vertical-component ground velocity counts from the Global Seismographic Network (GSN). Flat lines indicate quiet background microseisms; sharp vertical spikes show P-wave and S-wave arrivals.",
    whyItMatters: "Lets you visually inspect raw seismic wave motion in real time.",
    wikiUrl: `${wikiBase}/Seismogram`
  },
  correlation: {
    title: "Multi-Sensor Anomaly Detector",
    summary: "Continuously scans Global Seismographic Network waveforms (STA/LTA), M1.0+ micro-quake clustering, multi-station magnetic differentials, and NOAA space weather.",
    whyItMatters: "Combines independent physical domains to detect true crustal anomalies while filtering out solar storms.",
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
    summary: "Measures real-time X-ray output from the Sun in Watts per square meter (W/m²).",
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
