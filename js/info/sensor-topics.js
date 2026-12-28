const wikiBase = 'https://en.wikipedia.org/wiki';

// Each topic: title, what (what this tool shows), read (how to read it), limits (optional caveat), wikiUrl (optional).

export const SENSOR_TOPICS = {
  correlation: {
    title: "Anomaly Detector (experimental)",
    what: "The control panel for the site's automated checks. It looks at hot zones, active swarms, big quakes, a live seismometer and (optionally) magnetometers, and rolls them into one status. Space-weather numbers are shown here too, because they affect how much to trust the magnetic readings.",
    read: "Read the status badge first. Hover over the badge to see exactly what triggered it (a hot zone with its count and what is normal there, an active swarm with its count, an M5.5+ quake from the last 2 hours, a seismometer trigger with its ratio, or a magnetometer spike if that option is on; 'Solar Storm/Flare (EM Filtered)' means the Sun is active, so magnetic readings are being ignored). The seismogram is on the right.",
    limits: "This is a monitoring heuristic. It does not predict earthquakes and is not an alert system.",
    wikiUrl: `${wikiBase}/Earthquake_prediction`
  },
  detectorStatus: {
    title: "Detector Status",
    what: "The overall result of the checks. The map is split into 12 tectonic regions plus open-ocean cells, and each region is scored separately.",
    read: "NOMINAL (green): nothing notable. ELEVATED REGIONAL ACTIVITY (amber): a region has 35+ points, for example a hot zone or an M5.5+ quake. REGIONAL COINCIDENCE (amber): 65+ points in one region from at least two different kinds of evidence, such as a waveform trigger plus a swarm.",
    limits: "Each kind of evidence counts once per region, so ten aftershocks don't inflate the score. Points: waveform trigger 45, major quake 40, hot zone 35, magnetometer spike 35, sizes rising 30, active swarm 25 (a swarm alone doesn't raise the status). Aftershocks score nothing on their own: they are expected after a big quake, which scores itself.",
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
    limits: "Shows 'unavailable' if NOAA's feed can't be reached. The 24 h button next to it draws the last day.",
    wikiUrl: `${wikiBase}/Geomagnetic_storm`
  },
  solarWind: {
    title: "Solar Wind Speed",
    what: "The speed of the stream of particles from the Sun, measured by the DSCOVR satellite about 1.5 million km from Earth.",
    read: "Typical speeds are 300–500 km/s. Above 550 km/s the detector treats space weather as active and ignores magnetometer spikes.",
    limits: "Shows 'unavailable' if NOAA's feed can't be reached. The 24 h button next to it draws the last day.",
    wikiUrl: `${wikiBase}/Solar_wind`
  },
  xray: {
    title: "Solar X-Ray Flux",
    what: "How much X-ray energy the Sun is putting out right now, from NOAA's GOES satellite, in watts per square metre.",
    read: "Below 1e-5 is quiet to minor (A, B or C class). 1e-5 and above is an M-class flare or stronger. At that level the detector treats the Sun as active and ignores magnetometer spikes.",
    limits: "Shows 'unavailable' if NOAA's feed can't be reached.",
    wikiUrl: `${wikiBase}/Solar_flare`
  },
  liveSeismogram: {
    title: "Live Seismogram",
    what: "The last 10 minutes of ground motion from a real seismometer in the Global Seismographic Network, up-and-down component, drawn as a wiggly line.",
    read: "A flat, fuzzy line is normal background noise. A sudden burst of larger swings is shaking, which could be a local event or a distant earthquake. The chart title shows which station is being used. The 24 h button shows how loud the ground has been each hour for a day, as a multiple of a normal hour, so you can tell if now is unusual.",
    limits: "The data is about a minute behind real time, and the line is condensed to 150 points, keeping the biggest swing in each slice. The vertical scale is raw instrument counts, not a standard unit.",
    wikiUrl: `${wikiBase}/Seismogram`
  },
  tsunamiCheck: {
    title: "Tsunami Check",
    what: "A one-word summary of the Tsunamis tab: Quiet, Worth a look, Looks like a tsunami, or Official warning.",
    read: "Worth a look means a big shallow quake (M6.5+) happened in the last 36 hours, or a tsunami buoy or coastal gauge reads unusual. Looks like a tsunami means gauges or buoys are reading tsunami-like waves that match a quake's arrival time. Official warning means a warning centre (NOAA, Japan's JMA, or Indonesia's BMKG) has a tsunami warning in force; an official advisory or watch counts as Worth a look.",
    limits: "Apart from the official warnings, this is our own experimental check, not a warning. It is shown here for context and does not feed the detector's score. For your coast, follow your own warning centre.",
    wikiUrl: `${wikiBase}/Tsunami`
  },
  volcanoCount: {
    title: "Volcano Alerts",
    what: "Active means erupting or above their normal alert level right now, from the Smithsonian, USGS, New Zealand's GeoNet, the Japan Meteorological Agency and Indonesia's PVMBG.",
    read: "The number matches the list on the Volcanoes tab. Some volcanoes erupt quietly for years, so a steady count in the tens is normal.",
    limits: "Shown for context. It does not feed the detector's score.",
    wikiUrl: `${wikiBase}/Volcano`
  },
  seismicChart: {
    title: "Seismic Activity",
    what: "Blue bars count how many quakes were reported each hour over the last 24 hours (UTC). The orange line is the biggest magnitude in that hour, read against the right-hand axis.",
    read: "Taller bars mean more reported quakes. A tall bar with a high orange point usually means a big quake and its aftershocks.",
    limits: "Counts mix catalogues that record small quakes only where seismometers are dense (mainly the US, Italy, Turkey and New Zealand), so reporting coverage affects the bars as much as real activity does.",
    wikiUrl: `${wikiBase}/Moment_magnitude_scale`
  },
  emChart: {
    title: "Geomagnetic & Solar Telemetry",
    what: "Two lines over the last 45 minutes. Orange is how the magnetic field at the Newport, Washington observatory has changed (nT, left axis). Red is the Sun's X-ray flux on a log scale (right axis): 0 is 1e-7 W/m², and each +1 is ten times stronger.",
    read: "Both lines staying flat means calm conditions. A rising red line means a solar flare in progress. Orange moving together with the red line points to space weather, not the ground.",
    limits: "The 24 h button shows the last day in 10-minute averages, with the magnetic line measured from the day's middle value. Only one station is plotted. If the magnetometer feed is down, the chart keeps its last data.",
    wikiUrl: `${wikiBase}/Earth%27s_magnetic_field`
  }
};
