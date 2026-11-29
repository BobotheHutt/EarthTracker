const wikiBase = Array.of('https:/', 'en.wikipedia.org', 'wiki').join('/');

export const MAP_TOPICS = {
  map: {
    title: "Unified Geophysical & Seismic Map",
    summary: "Overlays real-time earthquakes (USGS M1.0+, plus EMSC M2.0+ outside USGS coverage), detected micro-quake swarms, P/S seismic wave rings, DART seafloor pressure buoys, tectonic plate boundaries, live USGS ground magnetometers (nT, off by default), and Earth's day/night solar terminator onto a single global view.",
    whyItMatters: "Lets you visually see whether magnetic perturbations, seafloor pressure shifts, or seismic swarms cluster along plate boundaries or on the sunlit ionospheric hemisphere.",
    wikiUrl: `${wikiBase}/Seismic_wave`
  },
  quakesLayer: {
    title: "Earthquake Markers (USGS + EMSC)",
    summary: "Plots live earthquake epicenters from the past 24 hours: USGS M1.0+ merged with EMSC M2.0+ (duplicates removed). Purple dots show micro-quakes (M1.0–2.4), blue shows M2.5–3.9, orange shows M4.0–4.9, and red shows M5.0+.",
    whyItMatters: "Small quakes show where faults are active, and clusters of them can precede (or simply accompany) larger events.",
    wikiUrl: `${wikiBase}/United_States_Geological_Survey`
  },
  swarmsLayer: {
    title: "Fault Swarm Cluster Detector",
    summary: "Highlights zones with dashed purple rings where 4 or more micro-quakes cluster within 25 km of each other in under 3 hours.",
    whyItMatters: "Sudden spatial-temporal swarms indicate active fault slip, fluid migration, or volcanic unrest along a specific fault segment.",
    wikiUrl: `${wikiBase}/Earthquake_swarm`
  },
  wavesLayer: {
    title: "P-Wave & S-Wave Propagation Rings",
    summary: "For earthquakes under 20 minutes old, draws expanding circles showing fast Primary (P) waves (~6 km/s, dashed blue) and slower Secondary (S) shear waves (~3.5 km/s, solid red).",
    whyItMatters: "Visualizes real-time seismic wave propagation across tectonic regions.",
    wikiUrl: `${wikiBase}/P-wave`
  },
  dartLayer: {
    title: "NOAA DART Seafloor Pressure Buoys",
    summary: "Plots 40 active Deep-ocean Assessment and Reporting of Tsunamis (DART) bottom-pressure recorders (NOAA NDBC list). A buoy turns red when an M6.5+ quake occurred within 3000 km in the last 2 hours; it is a prompt to check NOAA, not a tsunami warning.",
    whyItMatters: "DART buoys measure tiny seafloor pressure changes from passing tsunami waves. This site shows buoy locations only, not their readings.",
    wikiUrl: `${wikiBase}/Deep-ocean_Assessment_and_Reporting_of_Tsunamis`
  },
  faultsLayer: {
    title: "Tectonic Plate Boundaries & Fault Lines",
    summary: "Overlays the PB2002 global tectonic plate boundary model, showing subduction zones, transform faults, and spreading ridges.",
    whyItMatters: "Over 90% of global earthquakes occur along these plate boundaries.",
    wikiUrl: `${wikiBase}/Plate_tectonics`
  },
  magMapLayer: {
    title: "Map Ground Magnetometers (USGS)",
    summary: "Plots live horizontal magnetic field variations (in nanoTeslas) directly at USGS geomagnetic observatories.",
    whyItMatters: "Lets you compare how the hourly field change differs between stations. Off by default; any link to earthquakes is unproven.",
    wikiUrl: `${wikiBase}/Magnetometer`
  },
  magSpikeDetect: {
    title: "Magnetometer Spike Detection (Experimental)",
    summary: "When on, a station whose hourly field change exceeds the network median by 12 nT adds points to its region's coincidence score. Off by default.",
    whyItMatters: "There is no established link between magnetometer readings and earthquakes, and geomagnetic storms cause false positives, so this is disabled unless you opt in.",
    wikiUrl: `${wikiBase}/Geomagnetic_storm`
  },
  terminatorLayer: {
    title: "Day / Night Solar Terminator & Peak Zone",
    summary: "Shades the night side of Earth in real time and marks the subsolar point where solar X-ray and ultraviolet radiation hit directly overhead.",
    whyItMatters: "Helps distinguish sunlit ionospheric disturbances from nighttime geomagnetic behavior.",
    wikiUrl: `${wikiBase}/Terminator_(solar)`
  }
};
