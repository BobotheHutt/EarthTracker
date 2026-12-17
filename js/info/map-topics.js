const wikiBase = 'https://en.wikipedia.org/wiki';

// Each topic: title, what (what this tool shows), read (how to read it), limits (optional caveat), wikiUrl (optional).

export const MAP_TOPICS = {
  map: {
    title: "The Map",
    what: "One map for everything the site watches: earthquakes from the last 24 hours, quake sequences (swarms and aftershocks) and hot zones, tsunami buoys, plate boundaries and the day/night line. It shows the whole world and wraps around: drag sideways and the same events keep going past the edge, with each one drawn once.",
    read: [
      "The switch at the top left picks Live (today's quakes), History or Research. In Live, the magnitude pills choose which quakes show: M2.5+ by default, and 'M1+' adds the small ones. '< M1' (set apart on the left) swaps the map to just the tiny quakes below M1 and hides the rest; it asks first, once per visit, because there can be hundreds.",
      "History swaps the live quakes for every USGS earthquake of M4+ since 1900, in the live map's colours moved up the scale (purple M4, blue M5, orange M6, red M7+), sized like USGS's own maps (M4 small, M8 large); pick Live to go back. Zoomed out they are pictures drawn in advance; zoom in close and they become real dots you can click (the card looks the quake up at USGS). Clicking while zoomed out gives the counts for that area. Heat works here too: where the most quakes have been since 1900. Small quakes were only recorded worldwide in recent decades, so older years show mostly the big ones.",
      "Research shows the same record read in different ways, one view at a time, picked from the menu at the top of the panel (grouped as facts, official forecasts, and tested ideas by how they did), each with a 'How well does this work?' note from testing it on the past. Building up: places whose past 10 years have had more independent M5+ quakes (aftershocks not counted, only quakes that started something) than that place's own normal from 1900 on, compared within the same depth band and corrected for how the whole catalogue's recording has changed. The colour is how unlikely that is by luck: faint blue about 1 in 100, red 1 in a million or less; anything likelier than 1 in 100 isn't shown, since that much happens by chance. Checked on the real catalogue: places that scored higher at the start of 2006, 2011 and 2016 did get more M5+ quakes than normal in the following 10 years (about 1.2 times their normal for the faint ones, 1.4 to 3 times for the red ones), and places that didn't score got about their normal; from 2001 it made no difference. So it is a trend, not a forecast. Volcano unrest marks every volcano that has had an M4+ quake within 30 km (and no deeper than 40 km) in the past 14 days, coloured by how unusual that is for that volcano compared with its own record since 1973: blue usual, orange unusual (1 in 100 by luck), red very unusual (1 in 10,000). Quakes USGS lists after the daily update come straight from the live feed. Click a volcano for its quakes, its normal, its last eruption and any official alert. Checked every day from 1980 to 2025 against the Smithsonian's eruptions: a volcano normally has about a 1 in 1,000 chance of starting to erupt in any 14 days; after an M4+ quake nearby about 2 in 1,000, and after a very unusual number about 5 in 1,000 (more at volcanoes quiet for 10 years). But only about 3 in 100 eruptions had any such quake first, so the observatory's alert level (the Volcanoes layer) is what to follow. Small vs large maps the b-value: how big the quakes in each place tend to be, from the past 20 years of M4.7+ quakes no deeper than 70 km within 150 km. Worldwide there are about ten times as many M5s as M6s; red places have relatively more big ones, blue mostly small ones. Click a place for its numbers. Checked by mapping it from 1990-2010 and counting the M6+ quakes of 2010-2025: the reddest fifth of places had about 1.7 times as many as their small quakes suggested, the bluest fifth less than half; about as good as knowing where big quakes happened before. It shows what size quakes a place tends to have, not when. Some studies found b dropping before big quakes; this worldwide record didn't show that. Overdue? (seismic gaps) colours each place where M5.5+ quakes happen by how long since an M7+ quake last reached it: under 10 years, 10-30, 30-50, 50+, or not since 1900. A quake reaches about half its rupture length plus 50 km (50 km long for an M7, 500 km for an M9); aftershocks don't count. Some say the places quiet longest are 'overdue'. Checked by freezing the map every 5 years from 1975 to 2015 and counting the next 10 years: places last reached 10-30 years before had another M7+ 19% of the time, 50+ years 13%, none since 1900 under 5%. The quiet ones had big quakes less often, not more; places that have big quakes keep having them. Click a place for its last and biggest M7+. Off the map doesn't mean safe: Cascadia's last big quake was an M9 in 1700. Speeding up? (accelerating energy release) shows whether the M5+ quakes within 200 km of each place, over the past 15 years, have been releasing energy faster and faster: their running total (each quake's Benioff strain, the square root of its energy) bending upward toward today instead of rising in a straight line. Some studies said that comes before a big quake. Click a place to see its curve. Checked by freezing the map every year from 1995 to 2020: places speeding up had fewer M7+ quakes in the next 5 years than steady places just as busy (711 against about 1,010), and before M7+ quakes 9% of places were speeding up, about the same as anywhere at any time. A recent burst of quakes, such as aftershocks, is what usually bends the curve up. Tides & full moons shades the Earth tide right now: the Moon and the Sun stretch the solid ground as they do the sea, up to about 30 cm, most under the Moon and on the far side of the Earth, and most at new and full moon. It shows the Moon's phase and the next full and new moon; click a place for its tide now. Do quakes come at full moon or high tide? Checked on 27,655 M5+ quakes since 1976 (aftershocks left out): every part of the Moon's month had within 3% of its even share, and of 1,187 M7+ since 1900, 12.0% came within about 2 days of a full moon where an even spread gives 12.5%. 17.05% came within about an hour of high tide where they struck, against 16.67% by chance: studies find a small real effect for some faults, too small to tell when a quake will come. Energy over time charts the energy released by quakes in the area on screen, year by year since 1900, with a running total; move or zoom the map to change the area, touch the chart for a year, and the numbered circles mark the five biggest quakes there. One step of magnitude is about 32 times the energy, so a few giants outweigh everything else: worldwide the 1960 Chile M9.5 alone released a fifth of all the energy since 1900, the five M9s 40%, and all the quakes below M7 only about 7%. ULF signals tests another magnetic claim: that weeks before a big quake the field wobbles more at about 0.01 Hz, more up-and-down than sideways. Each night at the USGS observatories at Shumagin (Alaska), Guam and San Juan is scored as those studies do; above the dashed line is anomalous. Over 2013-2026 anomalous nights were followed by quakes no more often than chance once aftershock sequences are set aside, and for M6+ quakes less often. Aftershocks shows the official aftershock forecasts USGS publishes after notable quakes in or near the US (and the biggest elsewhere): the chance of aftershocks of M3+ to M7+ within a circle over the next day, week, month and year, updated as the sequence goes on. Click a quake for its latest forecast, read live from USGS, and how its first forecast turned out. We scored the first forecast of each of about 240 quakes: they track the real chances (when they said 30-70%, it happened 30% of the time) but ran high, about 60% of what they said overall; close in California (80 said, 74 happened), high elsewhere (234 and 120). Live quake cards show the forecast too, once USGS has issued one. Magnetic spikes checks a claim often made: that sudden jumps in the Earth's magnetic field come before quakes. It uses the 8 USGS magnetometers the site already shows. A spike is the field moving 12 nT more than that station usually does within an hour, not during a geomagnetic storm. For each spike in the past 30 days it lists whether an M4.5+ quake came within 200 km in the next 72 hours, and how often that happens anyway near that station. Click a station for its spikes. Checked on every station minute from 2010 to 2025: 7,562 spikes, 361 followed by such a quake where chance alone gives about 343, and quakes came just as often before spikes as after; it made no difference whether the window was 1 or 7 days, 100 or 300 km, M5+, or only big spikes. Jumps of thousands of nT are data glitches, not the Earth. Time-lapse replays the record from 1900 to today: each quake appears when it happened, with a ring, and fades; play, pause, drag the slider, pick the speed (a month to 5 years a second) and M5+ or M4+. The map fills up over the years mostly because seismometers got better, not because there are more quakes. Cross-section slices through the Earth: press Draw a line, then drag across the map from one end to the other (or click both ends; or pick Japan, Chile or Tonga) and every M4+ quake within 50, 100 or 200 km of that line is drawn side-on, by distance along the line and depth. Where one plate dives under another the quakes trace the sinking slab, down to about 700 km under Tonga. Click a dot for its magnitude, date and depth. While drawing, dragging draws instead of moving the map (zoom still works); the rest of the time the map moves as usual. On a small screen, the ▴ button folds the Research panel so you can see more of the map. It only shows where quakes were, so it has no forecast to test (Facts only). Analyze an area (under Analysis tools) makes the standard plots a seismologist starts with, for the area on screen or a box you draw (press Draw a box, then drag across the map, or click two corners): each quake's size over time coloured by depth, the count so far with and without aftershocks, the size distribution (Gutenberg-Richter, with the size above which every quake is recorded and the b-value), the depth histogram, and how the aftershocks of a chosen quake died away (the modified Omori law). Pick the years, the smallest size and the depths; below M4 the quakes are asked from USGS directly. Download the selection as CSV or GeoJSON. Facts only.",
      "Click any quake for its details. The card has a button that draws 50, 100, 250 and 500 km distance rings around it.",
      "🔥 (top right) shows where it's busiest (blue is light, red is dense or strong; bigger quakes count more). 📏 (bottom right, by the scale bar) measures distances: click points, press Esc to stop, ✕ removes the line. Both are off by default. Hover over a button to see what it does.",
      "The layers button (top right, stacked squares) opens the map layers: Quakes, Tsunami, Volcanoes, Magnetics and Sun, each with a switch for the whole group and the individual layers underneath. An orange dot on the button means something differs from the usual layers. ⛶ enlarges the map to fullscreen. A km/mi scale bar is always in the corner.",
      "On a desktop you can resize the map: drag the divider (wider or narrower), the bar under the map (taller or shorter), or the corner (both). Double-click a handle to reset. Your size is remembered in this browser.",
      "Click a row in the feed and the map flies to that quake the short way round.",
      "📍 Set location (top of the page) jumps to your area: pick a place or enter a US ZIP code. It's saved only in your browser, and quake cards then show how far each quake is from you."
    ],
    limits: "Quakes come from three catalogs (USGS, EMSC and New Zealand's GeoNet), merged so each event appears once.",
    wikiUrl: `${wikiBase}/Seismic_wave`
  },
  quakesLayer: {
    title: "Earthquake Markers",
    what: "Every earthquake from the past 24 hours: every event, every size, from USGS (the US, plus bigger quakes worldwide), the national networks of Italy (INGV), Iceland (Icelandic Met Office), New Zealand (GeoNet), France (RéNaSS), Switzerland (SED), the Netherlands (KNMI), the UK (BGS), Canada (NRCan), Japan (JMA), Greece (NOA), Mexico (SSN) and India (NCS), and EMSC (Europe and the rest of the world). When two of them list the same quake (within 30 seconds, 50 km and one magnitude unit) it is shown once, from the first in that order that has it. Each card says which agency it came from. Quakes below M1 are only drawn when you choose '< M1'.",
    read: "Bigger circle = bigger quake. Purple is under M2.5, blue is M2.5–3.9, orange is M4.0–4.9, and red is M5.0 and up. Click a circle to open its detail card. The M number in the feed and on each card uses the same colors.",
    limits: "Quakes under M2.5 are hidden by default (choose 'M1+' above the map to show them). They are reported reliably only where seismometers are dense (the US, Japan, Mexico, Italy, Greece, Iceland, Turkey, New Zealand and parts of Europe), so a quiet area elsewhere doesn't mean fewer quakes. Japan's quakes from the last few hours are automatic locations that JMA's staff review the next day, and Mexico's quakes below M4 can be up to a day late. Quakes below M1 come almost only from Japan, California, Nevada, Alaska, Utah, Yellowstone, Italy, Greece, Iceland and New Zealand (usually 400 to 600 a day, far more during a big sequence), and they are never listed in the Global Feed.",
    wikiUrl: `${wikiBase}/United_States_Geological_Survey`
  },
  swarmsLayer: {
    title: "Sequences & Hot Zones",
    what: "Two different questions, drawn as outlines. A sequence is a group of related quakes from the last 24 hours, of every size including the tiny ones below M1: each quake is linked to the earlier quake most likely to have set it off (bigger quakes reach farther and for longer), and linked quakes form a sequence. Its outline is drawn around its quakes. Pink dashes are a Swarm (no single quake stands out, typical of volcanoes and geothermal fields), teal dots are Aftershocks (one quake clearly bigger than the rest, and what followed it), and a solid red outline means Sizes rising (the newest quakes are bigger than everything before them). A purple grid area is a Hot Zone: a place busier than its own normal, judged against that place's average over the past year.",
    read: "Click an outline for its card: how many quakes (and how many below M1), the biggest, how many in the last 3 hours, and for a hot zone how many quakes would be normal there and how unlikely this many is by chance. A bright outline is active now (4 or more quakes in the last 3 hours); a faint one has gone quiet. Quake dots inside stay clickable. Both are listed in the feed (Sequences and Hot Zones tabs).",
    limits: "Each agency's quakes are counted against that agency's own past, because agencies see different quakes: Japan's network records thousands of small quakes USGS never lists, and comparing one with the other would make places look busy when they aren't. A hot zone counts only quakes at or above the smallest size the agency reliably records there: about M1 in Japan, Italy and much of the US, but about M4.5 where only USGS's and EMSC's worldwide catalogues are available. Where several agencies are checked in the same place, each must clear a higher bar, so more agencies don't mean more false alarms. Small quakes come in bursts, so the test allows for how bursty each agency's list normally is: a place that has dozens of tiny quakes a day isn't hot just because today has twice as many. Iceland, Mexico and the UK only publish recent days, so their quakes count once we have saved two months of their lists. 'Normal' comes from a file rebuilt every day from the past year, so a sequence that has gone on for weeks slowly becomes part of normal. Most sequences and hot zones are aftershocks or volcanic and geothermal activity, and 'Sizes rising' is not a prediction: most such sequences die down.",
    wikiUrl: `${wikiBase}/Earthquake_swarm`
  },
  wavesLayer: {
    title: "P & S Wave Rings",
    what: "For quakes under 20 minutes old and M2.5 or larger, two expanding rings show how far the shaking has travelled since the quake: a dashed blue ring for P-waves (about 6 km/s) and a solid red ring for S-waves (about 3.5 km/s).",
    read: "The red S-wave ring is the one that causes most of the damaging shaking. Inside the blue ring the P-wave has already passed; between the rings only the first, weaker wave has arrived.",
    limits: "Rings use fixed average speeds and assume a straight path, so they are an illustration, not a prediction of when shaking arrives somewhere.",
    wikiUrl: `${wikiBase}/P-wave`
  },
  tsunamiLayer: {
    title: "Tsunami Arrival Band (estimate)",
    what: "After a large shallow quake (M6.5+, 100 km deep or less), two faint pink dashed lines grow outward from it for 36 hours. The lines mark where the wave front could be right now: the inner one is the slower end of our estimate and the outer one the faster end.",
    read: [
      "The area between the lines is where the front could be right now. Buoys the lines have passed should show it first.",
      "We work out the fastest sea route to every point, using real ocean depth from NOAA (a tsunami travels at about 710 km/h over 4,000 m of water, faster where it is deeper, slower over shallow ground, and it cannot cross land). So the lines bend around islands and ridges. A tsunami can take many hours to cross an ocean.",
      "Click a buoy to see when the band reaches it and whether it has seen anything."
    ],
    limits: "This is an estimate, not a forecast. Our depth map is coarse (about 50 km squares), so it is good for open ocean and rough near coasts, and it says nothing about wave height. Not all large quakes make a tsunami. For warnings use tsunami.gov.",
    wikiUrl: `${wikiBase}/Tsunami`
  },
  guardianLink: {
    title: "NASA Ionosphere Check (GUARDIAN)",
    what: "When on, large shallow quakes (M6.5+) and the tsunami-buoy cards they affect show what NASA's GUARDIAN system has found, plus a link to its map. Off by default.",
    read: [
      "GUARDIAN is a NASA JPL research system. It watches the signals from GPS and similar navigation satellites. A large tsunami moves the air above it, and that can ripple the ionosphere, which changes those signals slightly. NASA's \"Scout\" detector flags satellite links that show it.",
      "Every 15 minutes our GitHub job copies NASA's small result file for each big recent quake: how many stations were checked, how many links Scout flagged, and how confident it is. We don't process any GPS data ourselves."
    ],
    limits: "NASA calls this experimental, and it is not a warning. Not every quake gets an analysis, and a quiet result doesn't mean no tsunami. For warnings use tsunami.gov.",
    wikiUrl: `${wikiBase}/Global_Positioning_System`
  },
  gaugeLayer: {
    title: "Coastal Sea-Level Gauges",
    what: "About 900 tide gauges along the world's coasts (from the IOC Sea Level Station Monitoring Facility) that report every 1 to 5 minutes, plus some slower ones. Every 15 minutes our own check looks for tsunami-like waves. Off by default.",
    read: [
      "A green dot is normal. A yellow dot has an unusual sea level for that gauge. A red dot has tsunami-sized waves that match a big quake's predicted arrival time. Grey dots report too slowly to check, or have no recent data. The colours mean the same as on the DART buoys: green normal, yellow worth a look, red tsunami-like.",
      "How the check works: the tide is removed, and a wave only counts if it is big for that gauge (it beats the gauge's own usual wobble and its biggest wave of the last day). Nearby gauges must agree, and with a big quake in play the wave must arrive no earlier than the sea-route model allows.",
      "Click a dot for its numbers, a chart of the last few hours with the tide removed, and when a wave from any big quake would reach it. The readings are about an hour behind, because removing the tide needs data on both sides."
    ],
    limits: "Raw, unverified readings, and an experiment, not a warning: for tsunami warnings follow your national tsunami warning centre. A lone gauge never turns red by itself, waves under about 15 cm are ignored, and harbors in fjords can slosh and look unusual.",
    wikiUrl: `${wikiBase}/Tide_gauge`
  },
  volcanoLayer: {
    title: "Erupting & Elevated Volcanoes",
    what: "Volcanoes that are erupting right now, or that a volcano observatory has raised above its normal alert level.",
    read: [
      "An orange triangle is a volcano the Smithsonian Global Volcanism Program lists as erupting. A yellow, orange or red triangle also has an official alert level from the observatory that watches it: USGS (US), GeoNet (New Zealand), the Japan Meteorological Agency or Indonesia's PVMBG. Yellow = advisory or minor unrest (Japan's level 2, Indonesia's Level II), orange = watch (Japan's level 3, Indonesia's Level III), red = warning or eruption (Japan's levels 4-5, Indonesia's Level IV). The card gives each agency's own wording too.",
      "Click one for its status, how long it has been erupting, its type and its last known eruption, with links to the Smithsonian page and the observatory's latest notice.",
      "Alert levels come from the US (USGS), New Zealand (GeoNet), Japan (JMA, checked every 5 minutes) and Indonesia (PVMBG, read from its MAGMA site every few hours). Volcanoes elsewhere only show as erupting, with no level: other countries' observatories (Chile, Colombia, Ecuador, Italy, Iceland and more) publish their levels as reports, not as data we can read."
    ],
    limits: "This is a look at official data, not a warning. Smithsonian counts an eruption as ongoing until it is declared over, so a volcano can show as erupting while it is quiet. For hazards near you follow your local authorities.",
    wikiUrl: `${wikiBase}/Volcano`
  },
  volcanoAllLayer: {
    title: "All Volcanoes (background)",
    what: "Every volcano that has erupted in the last 11,700 years (about 1,200), as small grey triangles. Off by default.",
    read: "Useful for seeing where volcanoes are compared with the quakes, such as along a subduction zone. Volcanoes that are erupting or elevated keep their own bigger markers.",
    limits: "Most of these have been quiet for a long time and are not a sign of danger.",
    wikiUrl: `${wikiBase}/Holocene`
  },
  dartLayer: {
    title: "Tsunami Buoys (NOAA DART)",
    what: "The 40 active deep-ocean DART buoys from NOAA. Each one sits on the seafloor and measures the height of the water above it, so a passing tsunami shows up as a small change.",
    read: [
      "Click a buoy for its latest reading from NOAA, how long ago it reported, and a 12-hour chart with the normal tide removed (our own tide model).",
      "Grey means we have no reading for that buoy yet (they load a few seconds after the page opens) or NOAA is not reporting it. Green is normal. Yellow means an unusual reading that a large quake could explain; unusual readings with no quake nearby are usually weather, so the dot stays green and the card says so. Red means NOAA switched that buoy to fast recording (event mode), or we see a possible tsunami signal after a large quake, or a big quake just happened near it.",
      "After a large shallow quake (M6.5+), the card shows when a tsunami could reach that buoy (the pink band on the chart). A signal only counts as 'possible tsunami' if it falls inside that window.",
      "If NOAA put the buoy into event mode, the card adds a second chart of its fast recording (every minute or 15 seconds). The red dashed line is the quake; the first minutes after it are mostly the ground shaking, and the smaller waves after that are the ocean.",
      "Buoys report in batches, so the latest reading can be hours old; the card says how old."
    ],
    limits: "Our tide-corrected values and the 'possible tsunami signal' label are experimental. They are not NOAA's detection and not a warning. For tsunami warnings use tsunami.gov.",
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
    what: "About 85 geomagnetic observatories worldwide (8 live USGS stations plus the INTERMAGNET network) showing how much the local horizontal magnetic field changed over the last hour, in nanoteslas (nT). Off by default.",
    read: "Small numbers (a few nT) are normal drift. A station turns red when its change passes 15 nT (50 nT near the poles, where the aurora makes the field swing more). During a geomagnetic storm (see Kp), many stations move together. Hover or tap a dot for its label; click for details and how old its newest reading is.",
    limits: "Experimental. A link between magnetic readings and earthquakes has not been established. INTERMAGNET stations are republished every 15 minutes and are usually 10 to 30 minutes behind, a few are hours behind (faded when over 3 hours old). Spike Detection still uses only the US stations.",
    wikiUrl: `${wikiBase}/Magnetometer`
  },
  magSpikeDetect: {
    title: "Magnetometer Spike Detection",
    what: "When on, a station whose hourly change is 12 nT or more above the median of all stations adds points to its region's score in the Anomaly Detector. Off by default.",
    read: "A match shows in the Detector Status badge's hover text as 'Mag Spike' with the station code. It is ignored automatically while the Sun is active (Kp 5+, strong X-rays or fast solar wind), since storms move the readings.",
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
    title: "Global Feed",
    what: "Three tabs beside the map: Quakes, Volcanoes and Tsunamis. A dot on the Tsunamis tab means a big shallow quake, buoy, tide gauge or official advisory needs a look (red and pulsing if something looks like a tsunami or an official warning is in force).",
    read: [
      "Quakes: the same quakes shown on the map, newest first, up to 60 at a time. Quakes, Sequences and Hot Zones switch between all events and the groups (see Sequences & Hot Zones); a group's quakes below M1 are counted but not listed. Recent or Strongest changes the order. The magnitude pills above the map filter this list too (M2.5+ by default). Quakes below M1 are never listed, even in '< M1' view (the list then shows M1.0 and up). Click a row to fly to that quake and open its card.",
      "Volcanoes: everything erupting or above its normal alert level, most serious first, with how long it has been erupting and its VEI (the biggest explosion size that eruption has reached, 0 to 8).",
      "Tsunamis: official messages from the last 24 hours first (NOAA's Pacific and National Tsunami Warning Centers, the Japan Meteorological Agency, and Indonesia's BMKG call on each M5+ quake there), then big shallow quakes (M6.5+, last 36 hours) with a rough guess at the wave size, then any tide gauges and buoys that read unusual. The official messages are the warning centres' own; the rest is our own experimental check, not a warning."
    ],
    limits: "Quakes come from USGS and EMSC, with GeoNet for small ones around New Zealand. Ages are measured from the quake's origin time, so a quake can appear in the list some minutes after it happened. The wave-size ranges are wide on purpose. Official tsunami messages are copied as the centres issue them (NOAA's within about 2 minutes); for your coast, follow your own warning centre.",
    wikiUrl: `${wikiBase}/Earthquake`
  }
};
