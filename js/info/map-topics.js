const wikiBase = 'https://en.wikipedia.org/wiki';

// Each topic: title, what (what this tool shows), read (how to read it), limits (optional caveat), wikiUrl (optional).

export const MAP_TOPICS = {
  map: {
    title: "The Map",
    what: "One map for everything the site watches: earthquakes from the last 24 hours, swarms and hot zones, tsunami buoys, plate boundaries and the day/night line. It shows the whole world and wraps around: drag sideways and the same events keep going past the edge, with each one drawn once.",
    read: "Use the magnitude pills (top left) to choose which quakes show (M2.5+ by default; 'All M1.0+' adds the smallest). Top right: Heat shows a density glow (blue = light, red = dense or strong; bigger quakes count more), Ruler measures distances (click points; Esc to stop; Clear to remove), Map Layers switches sensor overlays, and Fullscreen enlarges the map. Click any quake for its details, including a button to draw 50/100/250/500 km distance rings around it. On a desktop screen you can resize the map: drag the divider between the map and the feed (wider or narrower), the bar under the map (taller or shorter), or the corner (both). The feed fits itself to the map. Double-click a handle to reset; your size is remembered in this browser. Click a row in the feed beside the map and it flies to that quake by the shortest way round. Heat and Ruler are off by default; a km/mi scale bar is always shown in the corner. Use 📍 Set location (top of the page) to jump to your area, pick a place by UTC offset, or enter a US ZIP code; it is saved only in your browser and quake cards then show how far each quake is from you.",
    limits: "Quakes come from two catalogs (USGS and EMSC), merged so each event appears once.",
    wikiUrl: `${wikiBase}/Seismic_wave`
  },
  quakesLayer: {
    title: "Earthquake Markers",
    what: "Every earthquake from the past 24 hours: USGS events M1.0 and up, plus EMSC events M2.0 and up (mostly outside the US), with duplicates removed.",
    read: "Bigger circle = bigger quake. Purple is under M2.5, blue is M2.5–3.9, orange is M4.0–4.9, and red is M5.0 and up. Click a circle to open its detail card. The M number in the feed and on each card uses the same colors.",
    limits: "Quakes under M2.5 are hidden by default (choose 'All M1.0+' above the map to show them). They are only reported reliably in the US, so a quiet area outside the US doesn't mean fewer quakes.",
    wikiUrl: `${wikiBase}/United_States_Geological_Survey`
  },
  swarmsLayer: {
    title: "Swarms & Hot Zones",
    what: "Two kinds of clusters get a dashed ring. A pink ring is a Swarm: 3 or more M4.0+ quakes within 75 km of each other over the last 24 hours. A purple ring is a Hot Zone: 4 or more quakes of any size within 25 km in the last 3 hours (dense, current activity).",
    read: "Click an empty part of a ring for its count, peak magnitude and place. Quake dots inside a ring stay clickable. Both are listed in the feed (Swarms (24h) and Hot Zones (3h) tabs), where you can step through them.",
    limits: "Most swarms and hot zones are aftershock sequences or volcanic and geothermal activity, and most are not followed by a larger quake. A hot zone can include many tiny quakes, so it appears mostly where small quakes are well reported (such as the US).",
    wikiUrl: `${wikiBase}/Earthquake_swarm`
  },
  wavesLayer: {
    title: "P & S Wave Rings",
    what: "For quakes under 20 minutes old and M2.5 or larger, two expanding rings show how far the shaking has travelled since the quake: a dashed blue ring for P-waves (about 6 km/s) and a solid red ring for S-waves (about 3.5 km/s).",
    read: "The red S-wave ring is the one that causes most of the damaging shaking. Inside the blue ring the P-wave has already passed; between the rings only the first, weaker wave has arrived.",
    limits: "Rings use fixed average speeds and assume a straight path, so they are an illustration, not a prediction of when shaking arrives somewhere.",
    wikiUrl: `${wikiBase}/P-wave`
  },
  dartLayer: {
    title: "DART Tsunami Buoys",
    what: "The 40 active deep-ocean DART buoys from NOAA's station list. They sit on the ocean floor and sense tsunami waves passing overhead.",
    read: "A buoy is green normally. It turns red and larger when an M6.5+ quake happened within 3000 km of it in the last 2 hours. Click one for its ID, location and status.",
    limits: "This site only shows where the buoys are, not their readings. A red buoy is a prompt to check NOAA or tsunami.gov, not a tsunami warning.",
    wikiUrl: `${wikiBase}/Deep-ocean_Assessment_and_Reporting_of_Tsunamis`
  },
  faultsLayer: {
    title: "Plate Boundaries",
    what: "Orange lines from the PB2002 model showing where tectonic plates meet: subduction zones, transform faults and spreading ridges.",
    read: "Compare quake clusters with these lines. Most large quakes fall along them. Quakes away from the lines are usually on smaller faults inside a plate.",
    limits: "These are plate edges, not every fault. Many damaging faults (for example inside California or Asia) are not drawn.",
    wikiUrl: `${wikiBase}/Plate_tectonics`
  },
  magMapLayer: {
    title: "Magnetometer Stations",
    what: "Labels at 8 USGS geomagnetic observatories showing how much the local horizontal magnetic field changed over the last hour, in nanoteslas (nT). Off by default.",
    read: "Small numbers (a few nT) are normal drift. A station turns red when its change passes 15 nT. During a geomagnetic storm (see Kp), many stations move together.",
    limits: "Experimental. A link between magnetic readings and earthquakes has not been established.",
    wikiUrl: `${wikiBase}/Magnetometer`
  },
  magSpikeDetect: {
    title: "Magnetometer Spike Detection",
    what: "When on, a station whose hourly change is 12 nT or more above the median of all stations adds points to its region's score in the Anomaly Detector. Off by default.",
    read: "Matching detections appear in Active Detections as 'Mag Spike' with the station code. It is ignored automatically while the Sun is active (Kp 5+, strong X-rays or fast solar wind), since storms move the readings.",
    limits: "Experimental and unproven as an earthquake signal, so it is off unless you opt in. It can raise false alerts.",
    wikiUrl: `${wikiBase}/Geomagnetic_storm`
  },
  terminatorLayer: {
    title: "Day / Night Line",
    what: "Shades the half of Earth currently in darkness. The yellow dashed circle marks the point on Earth where the Sun is directly overhead right now.",
    read: "Gives context for the solar and magnetic readings, which behave differently on the sunlit side. It has no effect on the quake data.",
    limits: "Drawn from a simple sun-position formula, accurate to within a few degrees.",
    wikiUrl: `${wikiBase}/Terminator_(solar)`
  },
  quakeFeed: {
    title: "Global Seismic Feed",
    what: "A list of the same quakes shown on the map, newest first, up to 60 at a time.",
    read: "Use the Global Quakes, Swarms (24h) and Hot Zones (3h) tabs to switch between all events and the clusters (see Swarms & Hot Zones). Use Recent or Strongest to change the order. The magnitude pills above the map also filter this list (M2.5+ by default). The Swarms and Hot Zones tabs always list every event in a cluster, including the small ones. Click a row to fly to the quake and open its detail window.",
    limits: "Ages are measured from the quake's origin time, so a quake can appear in the list some minutes after it happened.",
    wikiUrl: `${wikiBase}/Earthquake`
  }
};
