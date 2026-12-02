const wikiBase = 'https://en.wikipedia.org/wiki';

// Each topic: title, what (what this tool shows), read (how to read it), limits (optional caveat), wikiUrl (optional).

export const SENSOR_TOPICS = {
  correlation: {
    title: "Anomaly Detector (experimental)",
    what: "The control panel for the site's automated checks. It looks at hot zones, swarms, big quakes, a live seismometer and (optionally) magnetometers, and rolls them into one status. Space-weather numbers are shown here too, because they affect how much to trust the magnetic readings.",
    read: "Read the status badge first, then Active Detections to see exactly what caused it. The seismogram and the notable-events list are on the right.",
    limits: "This is a monitoring heuristic. It does not predict earthquakes and is not an alert system.",
    wikiUrl: `${wikiBase}/Earthquake_prediction`
  },
  detectorStatus: {
    title: "Detector Status",
    what: "The overall result of the checks. The map is split into 12 tectonic regions plus open-ocean cells, and each region is scored separately.",
    read: "NOMINAL (green): nothing notable. ELEVATED REGIONAL ACTIVITY (amber): a region has 35+ points, for example a hot zone or an M5.5+ quake. REGIONAL COINCIDENCE (amber): 65+ points in one region from at least two different kinds of evidence, such as a waveform trigger plus a swarm.",
    limits: "Each kind of evidence counts once per region, so ten aftershocks don't inflate the score. Points: waveform trigger 45, major quake 40, hot zone 35, magnetometer spike 35, swarm 25 (a swarm alone doesn't raise the status).",
    wikiUrl: `${wikiBase}/Sensor_fusion`
  },
  staLta: {
    title: "Seismogram Trigger (STA/LTA)",
    what: "Compares the last 10 seconds of ground shaking against the average of the last 10 minutes on one seismometer (IU.ANMO in New Mexico, or IU.COR in Oregon or IU.HRV in Massachusetts if that one is unavailable).",
    read: "Around 1.0 is quiet background. A value of 3.2 or more counts as a trigger and adds points to that station's region.",
    limits: "One station is noisy: trucks, storms and distant quakes can all trigger it. A single trigger is not a confirmed earthquake.",
    wikiUrl: `${wikiBase}/Seismometer`
  },
  kp: {
    title: "Planetary Kp Index",
    what: "NOAA's 0–9 score for how disturbed Earth's magnetic field is, updated every 3 hours.",
    read: "0–4 is quiet to unsettled (green). 5 and above is a geomagnetic storm (the badge turns amber). While Kp is 5+, magnetometer detections are suppressed.",
    limits: "Shows 'unavailable' if NOAA's feed can't be reached.",
    wikiUrl: `${wikiBase}/Geomagnetic_storm`
  },
  solarWind: {
    title: "Solar Wind Speed",
    what: "The speed of the stream of particles from the Sun, measured by the DSCOVR satellite about 1.5 million km from Earth.",
    read: "Typical speeds are 300–500 km/s. Above 550 km/s the detector treats space weather as active and ignores magnetometer spikes.",
    limits: "Shows 'unavailable' if NOAA's feed can't be reached.",
    wikiUrl: `${wikiBase}/Solar_wind`
  },
  xray: {
    title: "Solar X-Ray Flux",
    what: "How much X-ray energy the Sun is putting out right now, from NOAA's GOES satellite, in watts per square metre.",
    read: "Below 1e-5 is quiet to minor (A, B or C class). 1e-5 and above is an M-class flare or stronger. At that level the detector treats the Sun as active and ignores magnetometer spikes.",
    limits: "Shows 'unavailable' if NOAA's feed can't be reached.",
    wikiUrl: `${wikiBase}/Solar_flare`
  },
  activeDetections: {
    title: "Active Detections",
    what: "The specific things behind the current status, one per line.",
    read: "Lines can be a hot zone or a swarm (place and quake count), an M5.5+ quake from the last 2 hours, a seismometer trigger (station and ratio) or a magnetometer spike (station and nT, only if that option is on). 'Solar Storm/Flare (EM Filtered)' means the Sun is active, so magnetic readings are being ignored.",
    limits: "'None' means no check has triggered.",
    wikiUrl: `${wikiBase}/Anomaly_detection`
  },
  liveSeismogram: {
    title: "Live Seismogram",
    what: "The last 10 minutes of ground motion from a real seismometer in the Global Seismographic Network, up-and-down component, drawn as a wiggly line.",
    read: "A flat, fuzzy line is normal background noise. A sudden burst of larger swings is shaking, which could be a local event or a distant earthquake. The chart title shows which station is being used.",
    limits: "The data is about a minute behind real time, and the line is condensed to 150 points, keeping the biggest swing in each slice. The vertical scale is raw instrument counts, not a standard unit.",
    wikiUrl: `${wikiBase}/Seismogram`
  },
  cloudLog: {
    title: "Notable Events",
    what: "The anomalies worth knowing about from the last 24 hours: swarms (3+ M4.0+ quakes within 75 km), hot zones (4+ quakes of any size within 25 km in 3 hours) and any M5.5+ earthquake. Newest first, times in UTC. It also catches events that happened while you weren't watching.",
    read: "Each line is one notable event with its place and size. An empty list means nothing in the past day met those thresholds, which is the normal quiet state.",
    limits: "Based on USGS data and checked every 5 minutes, so a brand-new event can take a few minutes to appear here."
  },
  seismicChart: {
    title: "Seismic Activity",
    what: "Blue bars count how many quakes were reported each hour over the last 24 hours (UTC). The orange line is the biggest magnitude in that hour, read against the right-hand axis.",
    read: "Taller bars mean more reported quakes. A tall bar with a high orange point usually means a big quake and its aftershocks.",
    limits: "Counts mix USGS M1.0+ (complete mainly in the US) and EMSC M2.0+, so reporting coverage affects the bars as much as real activity does.",
    wikiUrl: `${wikiBase}/Moment_magnitude_scale`
  },
  emChart: {
    title: "Geomagnetic & Solar Telemetry",
    what: "Two lines over the last 45 minutes. Orange is how the magnetic field at the Newport, Washington observatory has changed (nT, left axis). Red is the Sun's X-ray flux on a log scale (right axis): 0 is 1e-7 W/m², and each +1 is ten times stronger.",
    read: "Both lines staying flat means calm conditions. A rising red line means a solar flare in progress. Orange moving together with the red line points to space weather, not the ground.",
    limits: "Only one station is plotted. If the magnetometer feed is down, the chart keeps its last data.",
    wikiUrl: `${wikiBase}/Earth%27s_magnetic_field`
  }
};
