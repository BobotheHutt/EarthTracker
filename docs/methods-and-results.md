# Methods, tests and what we tried

The long record behind EarthTracker: how each part was built, how it did when tested, and what was tried and dropped. `CLAUDE.md` has the short current version. Add to this file when something is tested, changed or abandoned, especially when it didn't work.

The detailed sections are the README's text as it stood on 28 December 2026, kept word for word and sorted by topic. Test figures are the ones recorded at the time; they were not re-run when this file was made. The code headers of `js/analysis/` and `tools/backtest-*.mjs` have more.

**Known errors in the old text:** browsers re-download the page's code after every deploy, not only when a file changes; and "Historical view" is now called History.

## Tried and dropped

**Quakes and hot zones**
- Removing triggered quakes (aftershocks) from the hot-zone normals: found the same 7 of 8 real sequences but raised 16 false alarms instead of 3, because it also removes the ordinary clustering of busy places such as The Geysers and Hawaii.
- Gardner-Knopoff windows for that removal: the M3 window (23 km, 13 days) swallowed almost all of The Geysers.
- One USGS normal for every agency's quakes: false hot zones in northern Baja California from Mexico's extra small quakes. Each agency now has its own normal.
- A plain Poisson chance for hot zones: small quakes come in bursts, so ordinary busy days looked nearly impossible. Replaced by a negative binomial.
- The "Notable Events" list and the Cloudflare Worker's 5-minute log scan behind it: removed in December 2026.

**Tsunami**
- Tuning the buoy arrival window on the 30 November 2026 M7.4: inconclusive, because the tsunami was only 3 to 6 cm.
- Letting one tide gauge confirm by itself: not allowed, so one sloshing harbour can't raise an alarm.

**Research**
- Building up: giving bigger quakes more weight predicted worse than counting each once; time scales of 0.5 to 20 years did worse than 10. A plain sum of nearby scores made many mild places look red, so a spot shows its highest score.
- Volcano unrest: a 50 km radius, windows of 30 to 365 days and leaving out aftershocks did no better.
- Small vs large: a falling b-value before big quakes did not show in the worldwide record.
- Overdue?, Speeding up?, Magnetic spikes and ULF signals did not hold up. They stay on the site with their results.
- History dots at the live map's sizes: half a million of them merged into solid blobs.

**Infrastructure**
- GitHub's own timer for the frequent jobs: fired rarely and late, and doubled up with the Worker's start. The Worker starts them now.
- Waiting longer on a GitHub machine that can't reach an agency: doesn't help (2 of 59 machines couldn't reach the British Geological Survey while the other 57 could). A second machine retries instead.
- Four separate Worker requests per page, about 66 an hour for each open tab: now one combined request, 30 an hour.
- EarthScope's old text seismogram service was retired, so the page decodes miniSEED itself.

**Sources checked and left out:** see "Official volcano and tsunami alerts" below. Slow slip and GNSS are left out as too slow to show here.

## Live quakes, sequences and hot zones

### Map and layers

**Unified map:** a square map that shows the whole world and wraps around (drag sideways and the data continues; each event is drawn once, at the copy nearest the middle of the view). Layout: map and feed side by side on wide screens, stacked on phones.

**Unified map (layers):** earthquakes of every size from USGS, INGV (Italy), the Icelandic Met Office, GeoNet (New Zealand), RéNaSS (France), SED (Switzerland), KNMI (Netherlands), BGS (UK), NRCan (Canada), JMA (Japan), NOA (Greece), SSN (Mexico), NCS (India) and EMSC, de-duplicated in that order of preference (the national networks are in `js/feeds/national-quakes.js`, read every 5 minutes; Iceland, Mexico and India come through the Worker's `/iceland`, `/mexico` and `/india` relays; `node tools/test-national.mjs` checks the parsers and `.github/workflows/check-national-live.yml` checks them against the real agencies) (records from different catalogues are the same quake within 30 s, 50 km and one magnitude unit; records from one catalogue are never merged; `node tools/test-merge.mjs`; quakes are drawn as soon as USGS or EMSC answers and the slower agencies fill in; the page refreshes every minute but downloads the whole day from USGS, EMSC and INGV only on the first load and every 15 minutes, otherwise just the last hour, merged in by id: `node tools/test-quake-refresh.mjs`), P/S wave rings for fresh events, tectonic plate boundaries (PB2002), 40 active NOAA DART tsunami buoy locations, a day/night terminator, and (off by default) magnetometers: 8 live USGS stations plus about 80 INTERMAGNET observatories worldwide (republished every 15 min by `.github/workflows/magnetometers.yml` to the `data-magnetometers` branch; spike line 15 nT, 50 nT above 55° latitude).

**Map layers:** one Layers button (top right) opens a panel with a section per kind of data (Quakes, Tsunami, Volcanoes, Magnetics, Sun) (`js/ui/layer-groups.js`); on narrow maps it slides up from the bottom. Each section's switch shows or hides the whole group (three states: all, some, none) and remembers what was on inside; the individual switches with their (i) help sit underneath. A dot on the button means the layers differ from the defaults. Experimental or opt-in items (magnetometer spike detection, the GUARDIAN link) never count toward the group switch and are never switched on by it; spike detection also always starts off. Choices are remembered in the browser (`localStorage`, nothing sent anywhere). Adding a group is one entry in `GROUPS`.

**Map tools (off by default, top right of the map):** Heat (quake density heatmap), Ruler (click points; km and miles; Esc to stop), and a quake-card button that draws 50/100/250/500 km distance rings. Clear removes the ruler and rings.

**Resizable map (desktop):** drag the divider between the map and the feed, the bar under the map, or the corner grip; the feed card stretches to match. Double-click resets. Saved in the browser (`earthtracker.mapsize`).

**Magnitude colors:** one scale (purple < M2.5, blue M2.5-3.9, orange M4.0-4.9, red M5.0+) shared by map dots, feed numbers and quake cards (`magColor` in `js/util.js`).

**Set location (📍, top of the page):** quick-pick places grouped by UTC offset, a US ZIP code, or the device location. Saved in the browser's local storage only (`earthtracker.home`); ZIP lookups use `data/us-zip.txt` (GeoNames, CC BY 4.0) on the device, so nothing is sent anywhere. Quake cards show the distance from home.

**Quakes below M1 (map only, on request):** a separate '< M1' pill swaps the map to just the tiny quakes (smallest, faintest dots) and shows a note that bigger quakes are hidden. It asks first, once per visit (`sessionStorage`), because there can be hundreds, almost all where networks are dense. The Global Feed, the Seismic Activity chart and the detection worker always use M1.0 and up; feed rows still open a quake's card when its dot is hidden.

**Experimental (off by default):** magnetometer map layer and magnetometer spike detection.

### Live feed

**Live feed:** EMSC/SeismicPortal WebSocket pushes plus 60-second REST polling. Feeds fail independently; the status badge names any feed that is down.

### Detection worker and detector card

**Detection worker (`js/worker/`):** runs off the main thread: STA/LTA on a live GSN seismogram, **sequences**, **hot zones**, major-quake flags, and per-region scoring. Each sensor class (waveform, quake catalog, magnetometer) counts once per region; "Regional Coincidence" needs 65+ points from at least two classes (hot zone 35, sizes rising 30, active swarm 25; aftershocks score nothing on their own). Quakes below M1 are only drawn on request, but the worker gets every magnitude.

**Detector card:** status, GSN STA/LTA, Kp, solar wind, X-ray, a Tsunami Check summary and a volcano alert count (the last two are for context and don't feed the detector's score). The Notable Events list was removed on Dec 3 2026, and the Worker's log scan behind it later.

### Sequences

**Sequences (`js/analysis/sequences.js`):** the last 24 hours of quakes (every magnitude, earthquakes only) plus USGS M4.5+ from the past week as possible mainshocks. Each quake is linked to the earlier quake with the smallest nearest-neighbour distance eta = years x km^1.6 x 10^-M (Zaliapin & Ben-Zion); links below 10^-5 join quakes into a sequence (4+ quakes). Labels: aftershocks (mainshock 0.6+ above the next largest), sizes rising (the newest quarter beats everything before by 0.5+), otherwise swarm; active = 4+ quakes in the last 3 h. Drawn as an outline (convex hull) with a card. `node tools/test-sequences.mjs` checks it on made-up data; `.github/workflows/backtest-sequences.yml` runs `tools/backtest-sequences.mjs` on real USGS history (10 of 11 known cases labelled right).

### Hot zones

**Hot zones (`js/analysis/hot-zones.js`, `js/analysis/background.js`):** "busier than normal for this place". `.github/workflows/background.yml` runs `tools/build-background.mjs` daily: for each catalogue (USGS, EMSC, JMA, INGV, GeoNet, RéNaSS, SED, KNMI, NRCan, NCS from their own past year, see `tools/source-history.mjs`; NOA, IMO, SSN and BGS from our own growing archives on the data branch, used once they cover 60 days) it estimates the completeness magnitude per 1-degree block (maximum curvature + 0.2; M4.5 where there are too few quakes), counts quakes at or above it per 0.2-degree cell, measures how bursty the catalogue is (a negative-binomial size r from the spread of ordinary days in its busy places), and publishes `backgrounds.json` to the `data-background` branch (plus `background.json`, USGS only, for older copies of the page). Merged quakes remember every catalogue that listed them (`cats`, with each catalogue's own magnitude), and the worker counts each catalogue against its own background: the last 3 h and 24 h in each cell and its 8 neighbours, flagged when that many would happen with probability 1e-6 or less (negative binomial with the catalogue's r, so a place that always has dozens of tiny quakes isn't hot on an ordinary busy day; Poisson where the catalogue has no r) (and 4+ quakes), divided by the number of catalogues tested there (Bonferroni); touching cells merge into one zone, drawn as its grid squares. Counting each catalogue against its own past matters: comparing Mexico's SSN quakes with the USGS normal made false hot zones in northern Baja California (`tools/check-hot-zones-sources.mjs`). `.github/workflows/backtest-hot-zones.yml` runs `tools/backtest-hot-zones.mjs`: 7 of 8 real sequences found, 3 false alarms in 48 ordinary place-days, 0-1 zones a day worldwide. Removing triggered quakes from the background was tried and dropped (16 false alarms: it also removes the ordinary clustering of places like The Geysers). Without the file (before its first run) there are no hot zones and the feed says so.

### Seismogram, space weather and 24-hour baselines

**Seismogram:** EarthScope FDSN dataselect (miniSEED, decoded in `js/feeds/miniseed.js`) for IU.ANMO / IU.COR / IU.HRV BHZ, last 10 minutes.

**Space weather:** NOAA SWPC Kp, GOES X-ray flux, DSCOVR solar wind (used to suppress magnetometer detections during storms).

**24-hour baselines:** the live GSN seismogram and the geomagnetic/solar chart have a `24 h` button (`js/feeds/baseline-feeds.js`). It is fetched only when clicked, straight from EarthScope (the station's 1 Hz channel, about 190 KB, shown as hourly loudness relative to the day's median) and from USGS and NOAA (10-minute averages). The Kp and solar wind rows have the same `24 h` button (`js/ui/sparks.js`): 3-hour Kp bars from NOAA's Kp file and 15-minute wind speed from NOAA's real-time solar wind file (about 120 KB). Nothing is stored by us.

## Tsunami

### Buoys

**Live tsunami-buoy readings:** click a DART buoy for NOAA's latest water-height reading and a 12-hour tide-corrected chart. `js/analysis/tide.js` fits a harmonic tide model (13 constituents + a slow drift, robust least squares) to each buoy's own ~40-day history, removes the local mean, and sets each buoy's threshold from its own quiet history; `js/analysis/tsunami-context.js` gates 'possible tsunami' on a large shallow quake's travel-time window; NOAA's event mode (1-minute / 15-second data) is shown as the official signal, with its own waveform chart (quake time and expected arrival band marked). A calibration attempt on the Nov 30 M7.4 (arrival onsets from threshold and energy methods) was inconclusive because the tsunami was only 3-6 cm, so the arrival window is not tuned to observations yet (it comes from the depth model). The files come through the Worker's `/dart/<id>` relay (NOAA's server sends no CORS header). Experimental and not a warning system.

**All buoy dots from one file:** `.github/workflows/buoys.yml` runs `tools/build-buoys.mjs` about every 5 minutes on GitHub's machines. It downloads every DART file from NOAA, runs the same tide analysis as the buoy card, and force-publishes one small `buoys.json` to the `data` branch (a single commit, so `main` history stays clean). The page reads it from `raw.githubusercontent.com` (`js/feeds/dart-data.js`), so every dot has a real colour without clicking. If the file is missing or older than 2 hours the page falls back to loading buoys one at a time through the Worker relay. The fast-recording (event mode) chart still comes from the relay when a card is opened.

**Worker fast lane:** `buoys.json` also carries a compact tide model per buoy. While an M6.5+ shallow quake could be reaching buoys (or NOAA has one in event mode), the Worker (cron every minute) re-checks only those buoys (max 8) from the newest lines of NOAA's file using that model, and serves the result at `/buoys-live` (stored in KV only when something changes). The page overlays it on the 5-minute file. Checked against the full analysis: 92% same status, 3 misses and 12 extra flags in 195 borderline cases; about 0.2 ms of analysis per buoy. `node tools/test-worker.mjs` re-runs the check. The Worker file is a single pasted file, so its helpers are copies of `js/analysis/tide.js` (keep them in step).

### Coastal sea-level gauges

**Coastal sea-level gauges:** an optional layer in the Tsunami group. `.github/workflows/gauges.yml` runs `tools/build-gauges.mjs` every 15 minutes: it reads the newest hours from about 900 fast IOC Sea Level Station Monitoring Facility tide gauges (about 160 slower ones are shown only as 'alive'), runs `js/analysis/gauge-detect.js` and publishes `gauges.json` (plus a daily `gauge-ref.json` of what is normal for each gauge) to the `data-gauges` branch. The detector removes the tide (2-hour quadratic fit), counts a wave only if it beats 15 cm, 8x the gauge's wobble and 2x its biggest wave of the previous day, pools agreeing gauges within 300 km (4 points to confirm), and with a qualifying quake in play requires the wave to arrive no earlier than the sea-route model allows. Backtested on ten tsunamis (M7.5 to 9.1: Tohoku 2011, Illapel 2015, Kaikoura 2016, Chiapas 2017, Alaska 2018 and 2021, Kermadec 2021, South Sandwich 2021, Noto 2024, Kamchatka 2025) and four ordinary days: gauges flagged for every tsunami (Kamchatka 163, Illapel 105, Tohoku 39, Chiapas 29, Kermadec 28, Alaska 2021 16, Kaikoura 7, Noto 6, South Sandwich 3, Alaska 2018 2) and 5 in total across the four ordinary days. Wave heights are fitted to the same records (`js/analysis/tsunami-amplitude.js`). A lone gauge never confirms by itself. Experimental, raw data, not a warning. `node tools/test-gauges.mjs` checks the detector on made-up data.

### Arrival band

**Tsunami arrival band (estimate):** after an M6.5+ quake at 100 km depth or less, two faint pink dashed lines mark the estimated wave front for 36 hours (`js/map/tsunami-layer.js`). They follow sea routes: `js/analysis/travel-time.js` runs a shortest-path search over NOAA ETOPO 2022 ocean depth (`data/bathy.bin`, 0.5 degree cells, 1 byte each, public domain) with wave speed sqrt(g x depth), so fronts bend around land and slow over shallows; the arrival window used for buoys is 7% early to 12% late around that time. The depth file is fetched only when a qualifying quake exists; until then (or if it fails) plain 630-850 km/h circles are used. Buoys the front is at get a pink outline. Drawn faint and labelled as an estimate (0.5 degree grid: fine for open ocean, rough near coasts; no wave height). Toggle: the Tsunami chip.

### NASA GUARDIAN

**NASA GUARDIAN check (off by default):** a switch in the Tsunami layers. For each M6.5+ shallow quake in play, `tools/build-gauges.mjs` copies NASA JPL's small GUARDIAN "Scout" event file (stations checked, satellite links flagged, confidence) into `gauges.json`; the quake card, buoy card and Tsunamis tab show it with a link to NASA's map (`js/info/guardian.js`). The big GNSS (TEC) files are deliberately not downloaded. Untested against a live event until a real one occurs.

## Volcanoes and official alerts

### Volcanoes

**Volcanoes:** the Volcanoes layers show volcanoes that are erupting (Smithsonian GVP) and ones a US observatory has raised above normal (USGS HANS: yellow, orange or red), as triangles with a status card; every Holocene volcano is an optional grey background layer (off by default). GVP sends no CORS header, so `.github/workflows/volcanoes.yml` runs `tools/build-volcanoes.mjs` every 6 hours and publishes `volcanoes.json` to the `data-volcanoes` branch; USGS alert levels are read live from the browser (`js/feeds/volcano-data.js`, `js/map/volcano-layer.js`). Triangles sit in their own pane just under the quake dots so quakes stay clickable.

### Official volcano and tsunami alerts

**Official volcano and tsunami alerts (`js/feeds/official-alerts.js`):** Japan's eruption warnings (JMA `bosai/volcano` JSON, read by the page) and Indonesia's activity levels (PVMBG's MAGMA levels page, read by `tools/build-volcanoes.mjs` and matched to the Smithsonian volcanoes) join the USGS and GeoNet levels on the volcano layer. The Tsunamis tab lists the last 24 hours of official messages: NOAA PTWC and NTWC bulletins (the Worker's `/tsunami-noaa` route, cached 60 s), JMA's tsunami warnings, advisories and forecasts, and BMKG's tsunami call on each M5+ quake (`js/feeds/tsunami-official.js`, every 2 minutes). An official warning makes the badge say OFFICIAL WARNING. `node tools/test-alerts.mjs` checks the parsers on saved answers; `.github/workflows/check-alerts-live.yml` checks them against the real agencies. Checked and left out: Chile's Sernageomin (fails certificate checks), Ecuador's IG-EPN (refuses automated requests), and Colombia, Mexico, Chile's SHOA, Italy's INGV-OE and Iceland's VONA feed (reports and PDFs only, or out of date).

## History and Research

### Overview

**History and Research (the Live / History switch and the Research mode button, on request):** every USGS (ComCat) earthquake of M4+ since 1900, about 553,000, shown instead of the live quakes (History, with its own pills for M4+ to M7+: zoomed out, M5+ and up is drawn in the page from `replay-m5.bin.gz` in place of the pre-drawn tiles, which hold every M4+, and zoomed in the area files are drawn from the chosen size up; the live magnitude pills belong to Live only; the live dots, wave rings and outlines carry the class `live-quake` and are hidden while it is on) in the site's four colours moved up the scale (purple M4, blue M5, orange M6, red M7+) with USGS's sizes, with the Heat button showing where they are densest (a daily half-degree file, `daily/<day>/heat.bin.gz`, then the quakes themselves from zoom 5). Research shows the record read in different ways, one view at a time, each with a 'How well does this work?' note, picked in Research mode (the button at the top right; its panel takes the switch's place) from a menu with tabs by subject, Explore, Quake patterns, Volcanoes and Signals (`index.html` `.research-menu`, handled in `js/ui/map-mode.js`), each item marked with its verdict (`.ev-ic`, explained in `.rs-legend`): a new view is one more item in its tab, a `.research-body` for its panel and a lazily made layer in `map-mode.js`;

### Building up

Building up (the past 10 years of independent M5+ quakes against that place's own normal)

### Volcano unrest

Volcano unrest (`js/analysis/volcano-unrest.js`, `js/map/volcano-unrest.js`: M4+ quakes no deeper than 40 km within 30 km of each Holocene volcano in the past 14 days against that volcano's own normal since 1973, scored like Building up; the daily job writes every volcano's normal and the past 14 days' quakes to `daily/<day>/unrest.json.gz`, about 30 KB, and the page adds USGS quakes from the live feed; `tools/backtest-volcano-unrest.mjs` checks it against the Smithsonian's eruptions since 1960: from 1980 to 2025 an eruption started within 14 days about 1 in 1,000 times normally, 2 in 1,000 after any such quake, 5 in 1,000 after a very unusual number (score 4+), and the same in 1980-2002 and 2002-2025, but only 3% of eruptions had any such quake first)

### Small vs large

Small vs large (`js/analysis/bvalue.js`, `js/map/bvalue-layer.js`: the b-value of each 1-degree place from the past 20 years of M4.7+ quakes no deeper than 70 km within 150 km, Aki-Utsu, pulled toward the world's b where quakes are few, shown where 50+ went in; the daily job writes `daily/<day>/bvalue.json.gz`, about 15 KB, and the page draws it on one blurred canvas; `tools/backtest-bvalue.mjs`: mapped from 1990-2010, the lowest fifth of places had 1.7x the independent M6+ quakes of 2010-2025 that their own M4.7+ count predicted with one b, the highest fifth 0.44x, alike from 1980 and 1995 and for M6.5+; a 5-year drop in b was not followed by more M6+)

### Overdue? (seismic gaps)

Overdue? (seismic gaps: `js/analysis/seismic-gaps.js`, `js/map/seismic-gaps-layer.js`: each 1-degree place with 10+ M5.5+ quakes no deeper than 70 km within 100 km since 1964, by how long since an M7+ no deeper than 70 km last reached it, reach being half the rupture length, 10^(0.5M-1.8)/2 km, plus 50 km, aftershocks within 2 years of an equal or bigger one not counted; the daily job writes `daily/<day>/gaps.json.gz`, about 20 KB, with the test below, and the page adds USGS M7+ quakes from the live feed; `tools/backtest-seismic-gaps.mjs`: the map frozen every 5 years from 1975 to 2015, an M7+ reached places last reached 0-10, 10-30, 30-50 and 50+ years before 18%, 19%, 16% and 13% of the time in the next 10 years, places with none since 1900 4.5%: no rise with time, as Kagan and Jackson found)

### Speeding up? (accelerating energy release)

Speeding up? (accelerating energy release: `js/analysis/acceleration.js`, `js/map/acceleration-layer.js`: for each 1-degree place with 20+ M5+ quakes no deeper than 70 km within 200 km in the past 15 years, the curvature C of their running Benioff strain, the RMS of the best A + B (now - t)^m with B < 0 and m 0.1-0.9 over the RMS of a straight line, under 0.7 called accelerating; the daily job writes `daily/<day>/accel.json.gz`, about 18 KB, with the test; a click redraws the place's curve from the area files, this year's file and the live feed; `tools/backtest-acceleration.mjs`: frozen every year 1995-2020, accelerating places had 711 M7+ within 200 km in the next 5 years where steady places as busy over the last 2 years had 1,012 (0.70x; 0.57-1.10x for other windows, radii and sizes), and 8.6% of places were accelerating before M7+ quakes against 8.3% of all place-times, as Hardebeck et al. 2008 found)

### Tides & full moons

Tides & full moons (`js/analysis/earth-tides.js`, `js/map/tides-layer.js`: the Moon's and the Sun's positions from Meeus's low-precision formulas, the degree-2 tide-raising pull of both at any place, shaded live on a canvas with markers where each is overhead, the Moon's phase and the next full and new moon, and a click's tide phase and size; the daily job writes `daily/<day>/tides.json.gz`, under 1 KB, the test for the panel's two charts; `tools/backtest-tides.mjs`, Gardner-Knopoff mainshocks: the Moon's phase at 27,655 M5+ no deeper than 70 km since 1976, Schuster p 0.3, every eighth within 3% of even, and at 1,187 M7+ since 1900, 12.0% within 1.8 days of a full moon against 12.5%; the local tide's phase, p 0.2, 17.05% within 30 degrees of high tide against 16.67%, a 1-2% lean since 2001 (p 0.02) and none before)

### Energy over time

Energy over time (`js/analysis/energy.js`, `js/map/energy-layer.js`: the radiated energy of each M5+ quake, log10 E = 1.5 M + 4.8, summed by year for the area on screen from the time-lapse's `replay-m5.bin.gz`, this year's file and the live feed, on one canvas chart with the running total, and the five biggest in the area numbered on the map; no file of its own; worldwide since 1900 the 1960 M9.5 is 20% of the energy, the five M9s 40%, everything below M7 7.5%, M4-4.9 0.3%)

### ULF signals

ULF signals (`js/analysis/ulf.js`, `js/map/ulf-layer.js`, `tools/ulf-fetch.mjs`: each night, local midnight to 4 am, the power of Z and H around 0.01 Hz from the USGS 1-second data at Shumagin, Guam and San Juan (Welch FFT), storm nights (Kp 4+) left out, anomalous when log Z/H is 2 sigma above the past 30 quiet nights, as in Hayakawa's studies; the daily job keeps 195 nights per station and fetches only new ones; `tools/backtest-ulf.mjs`: 6,896 nights scored 2013-2026, 401 anomalous; a quake within 150 km in 30 days after 19.7% of them vs 14.8%, but only from Shumagin's aftershock sequences; mainshocks only 8.5% vs 7.0%, shift test p 0.3-0.44; M6+ less often than other nights)

### Aftershocks

Aftershocks (`js/analysis/aftershock-forecast.js`, `js/map/aftershock-layer.js`, `js/info/aftershock-card.js`, `tools/oaf-fetch.mjs`: USGS's official aftershock forecasts (the ComCat "oaf" product), the latest one read live for the quake card and the map; the daily job scores the first forecast of each of the ~240 quakes since 2019 against the quakes that followed inside its circle, at the sizes its catalogue records fully, reusing yesterday's file so each day fetches only what's new; `tools/backtest-aftershock.mjs`: said 315, happened 194, about 60% (46-72% resampling quakes); California 80 and 74, elsewhere 234 and 120; counts inside the 95% range 99.5%)

### Magnetic spikes

Magnetic spikes (`js/analysis/mag-spikes.js`, `js/map/mag-spikes-layer.js`: the live detector's rule, a USGS station's H moving 12 nT more than its median within 60 minutes with Kp under 5, spikes within 24 hours counted once; the daily job reads the past 30 days of minute data for the 8 stations from USGS and Kp from GFZ, and writes each spike, whether an M4.5+ quake came within 200 km in the next 72 hours, and each station's chance of that in any 72 hours over 15 years to `daily/<day>/magspikes.json.gz`; the page adds spikes in the past hour from the live feed; `tools/backtest-magnetic.mjs` runs the same rule over 2010-2025, with BGS's copy of the minute data where USGS has gaps: 7,562 spikes, 361 followed where about 343 were expected, and as many quakes before spikes as after)

### Time-lapse

Time-lapse (`js/map/timelapse.js`: the record replayed from 1900 on one map-sized canvas, quakes appearing and fading, drawn in batches by colour and fade so 14,000 at once take about 5 ms a frame; M5+ from `<ver>/replay-m5.bin.gz`, about 0.8 MB, or M4+ from `all.bin.gz`, about 4 MB)

### Analyze an area

Analyze an area (`js/analysis/area-tools.js`, `js/map/area-layer.js`: the area on screen or a drawn box, date line safe; both drawing views use `js/map/draw-gesture.js`, a mode their button turns on in which a drag draws instead of panning, or two clicks; the M4+ quakes from `all.bin.gz`, this year's file and the live feed, or below M4 straight from USGS's FDSN event service, the request split at the date line and in time until each part holds at most 20,000, up to 100,000 in all; Chart.js plots of size over time, the running count with Gardner-Knopoff mainshocks, the size distribution with Mc by maximum curvature plus 0.2 and b by Aki-Utsu with Shi-Bolt error, depth, and aftershock rates with a maximum-likelihood modified-Omori fit; CSV and GeoJSON download; no file of its own)

### Cross-section

Cross-section (`js/map/cross-section.js`: a line drawn on the map or a preset makes a great-circle line; the M4+ quakes within 50/100/200 km of it, from the area files along the band plus this year's, are drawn on a canvas by distance along the line and depth).

### How the files are built and published

`.github/workflows/history.yml` runs `tools/build-history.mjs` daily and publishes to Cloudflare R2 (`data.earthtracker.net/history/`): once a year it redraws the past as pre-drawn tiles up to zoom 4 (`tools/history-tiles.mjs`, 8-bit palette PNG at 2x: 4 colours x 64 opacities) and one compact file per zoom-5 map area (`js/analysis/history-codec.js`, about 9 bytes a quake before gzip), all under a version folder that browsers keep for good; each day it fetches only this year's quakes from USGS and rebuilds `daily/<day>/current.bin.gz` and `trend.json.gz`; only `manifest.json` changes in place. The page (`js/map/history-layer.js`, `js/ui/map-mode.js`) loads nothing until History or Research is chosen: tiles when zoomed out, area files only for the areas in view from zoom 5, and a click looks the quake up at USGS by its time (the files carry no ids).

### The Building up trend: method and tests

The trend (`computeTrend` in `js/analysis/history.js`) counts only independent quakes (nearest-neighbour links, among quakes at or above their era's complete magnitude: M7.5 from 1900, 6.3 from 1918, 5.5 from 1964, 5.0 from 1976), spread over 50 km, per depth band (0-70, 70-300, 300+ km), each 1-degree cell tested with its 8 neighbours (about 300 km across, like the hot zones); scored by how unlikely the past 10 years are by chance (-log10 of the Poisson tail; shown from 2 = 1 in 100, faint blue, to 6 = 1 in a million, red; a heat spot shows the highest score under it, so many mild places don't add up to red). Checked on the real catalogue (score at the start of 2001, 2006, 2011, 2016 against the following 10 years): from 2006, 2011 and 2016 higher scores were followed by more M5+ quakes than normal (about 1.2x for 2-3, 1.4-3x for 6+, unscored places about 1x); from 2001 no difference. Settings from `.github/workflows/backtest-history.yml` (`tools/backtest-history.mjs`, 1980-2025): a 10-year time scale beat 0.5-20 years, counting each quake once beat weighting big ones, and recent activity improved next year's forecast of where M5+ quakes happen by about 1.3% (42 of 46 years); on made-up data it finds 0.1% when nothing changes and 12% when places have active spells. Needs the R2 secrets (see Deployment).

## Infrastructure

### Cloudflare Worker

**Cloudflare Worker (`worker/`):** the DART relay, the national quake relays (`/iceland`, `/mexico`, `/india`: the quake lists on the Icelandic Met Office's, SSN's and India's National Center for Seismology's own pages, which don't let other websites read them, as JSON, cached 2 to 5 minutes; India's 3 MB page is read only as far as the last two days, then the download is stopped; the page reads these three and NOAA's bulletins (`/tsunami-noaa`) in one request, `/lists`, every 2 minutes, because each request to a Worker counts toward the plan: `js/feeds/worker-lists.js`), the tsunami fast lane and the starts of the GitHub data workflows (below). It is deployed separately from the site: in the Cloudflare dashboard, open the Worker, choose Edit code, replace everything with `worker/index.js` and deploy. Changes to it do not go out with the site. (It used to keep a 5-minute "Notable Events" log at `https://api.earthtracker.net/`; the site stopped showing it on Dec 3 2026 and the scan was removed. `/` now answers with a short status.)

### Security

**Security:** Content-Security-Policy meta tag; Leaflet and Chart.js pinned with SRI hashes; all external text is HTML-escaped.

### Testing

Unit tests: `for f in tools/test-*.mjs; do node $f; done` (`tools/test-history.mjs` covers the historical files and every Research view's analysis). Each Research view's backtest runs on the published catalogue, e.g. `node tools/backtest-seismic-gaps.mjs all.bin.gz` with `all.bin.gz` from `https://data.earthtracker.net/history/<ver>/all.bin.gz` (the version is in `manifest.json`). A push to a working branch that changes `tools/build-history.mjs` runs the whole daily build from USGS as a dry run (nothing published).

### Deployment

Every push to `main` runs `.github/workflows/pages.yml`, which runs `tools/stamp.mjs`: it copies the site into `_site/`, bumps `version.json` (patch 0-9, then minor 0-99, then major; committed back by the workflow with `[skip ci]`), stamps that version into the page (shown in the footer) and and generates an import map that gives every JS file a `?v=<version>` URL,, so browsers re-download files exactly when they change. Nothing needs bumping by hand and new files are picked up automatically.

One-time setup: **repo Settings → Pages → Build and deployment → Source: GitHub Actions** (the custom domain `earthtracker.net` stays configured there). If Source is still "Deploy from a branch", GitHub's built-in deploy runs after ours and overwrites it with the unstamped files.

Local preview: `python3 -m http.server` in the repo root works unbuilt (the footer shows "dev (unbuilt)"). To test the built version: `node tools/stamp.mjs && cd _site && python3 -m http.server`.

### Deploying the Worker

In the Cloudflare dashboard: open the `earthtracker-detector` Worker, choose Edit code, replace everything with `worker/index.js` and deploy (or from a terminal: `cd worker && npx wrangler deploy`, after setting the real KV namespace id in `wrangler.toml`). The Worker needs the cron trigger `* * * * *` (every minute: the tsunami fast lane runs each minute and the data workflows are started on their own minutes), a KV binding named `ANOMALY_KV`, the custom domain `api.earthtracker.net`, and a secret `GH_TOKEN` (fine-grained token for this repo, Actions: read and write). The four data workflows (buoys, gauges, magnetometers, volcanoes) have no GitHub schedule of their own: the Worker starts them, so without `GH_TOKEN` their data stops updating.

### Historical data on Cloudflare R2

The Historical view's files live in an R2 bucket served at `https://data.earthtracker.net/history/` (`CONFIG.apis.history` in `js/config.js`). One-time setup in the Cloudflare dashboard:
1. **R2 → Create bucket** `earthtracker-data` (the name is set in `.github/workflows/history.yml`).
2. The bucket's **Settings → Custom Domains → Connect Domain**: `data.earthtracker.net`.
3. The bucket's **Settings → CORS policy**: `[{"AllowedOrigins":["https://earthtracker.net","https://www.earthtracker.net"],"AllowedMethods":["GET","HEAD"],"AllowedHeaders":["*"],"MaxAgeSeconds":86400}]` (the page reads the index and data files with `fetch`).
4. **R2 → Manage R2 API Tokens → Create API token**: Object Read & Write, this bucket only.
5. In this repo: **Settings → Secrets and variables → Actions**: on the **Secrets** tab: `R2_ACCOUNT_ID` (the account id shown on the R2 page), `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` (from the token).
6. Run **Actions → Historical earthquakes → Run workflow** once (it then runs daily). Without the secrets the workflow does nothing.
If a Cloudflare security rule (Bot Fight Mode, a challenge or WAF rule) applies to the whole zone, make sure it skips `data.earthtracker.net`: the page's requests can't answer a challenge.

## Caveats

* Magnetometer "spikes" are only drift over the last hour relative to the network median. The Magnetic spikes Research view tested the rule on 2010-2025: no better than chance. Treat as experimental.
* The coincidence score is a heuristic, not a forecast.
* The Research views are scored on the past with the numbers shown in each view. The ones that "work a little" say where quakes tend to happen, not when; none of them predicts a quake.

## Data sources

USGS (live quakes, the ComCat catalogue since 1900, geomagnetism, US volcano alerts), EMSC/SeismicPortal, the national networks listed above (INGV, IMO, GeoNet, RéNaSS, SED, KNMI, BGS, NRCan, JMA, NOA, SSN, NCS), JMA and PVMBG volcano warnings, the Smithsonian Global Volcanism Program, EarthScope (GSN waveforms), IOC Sea Level Station Monitoring Facility (tide gauges), NOAA SWPC, NDBC and ETOPO 2022, NASA JPL GUARDIAN, INTERMAGNET (via BGS), GFZ Potsdam (Kp, for the magnetic backtest), Peter Bird / Fraxen (PB2002), GeoNames.

> **Disclaimer:** For informational and educational use only. Not an official earthquake early-warning or tsunami-alert system. Our own analysis (hot zones, swarms, the Anomaly Detector, the tsunami and tide-gauge checks, and the wave-size guesses, and the Research views) is for exploring, not for safety decisions.
