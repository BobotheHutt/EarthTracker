# EarthTracker

Live earthquake and geophysics map at earthtracker.net. Plain HTML, CSS and JavaScript modules: no framework, no `package.json`, no bundler. Leaflet, Leaflet.heat and Chart.js load from CDNs, pinned with integrity hashes in `index.html`.

This file says how the project works, where things are and what trips people up. `README.md` is the short public introduction; `ROADMAP.md` has the principles and what is still open. `docs/methods-and-results.md` is the long record: full methods, test figures, and what was tried and dropped. Read it before changing a method or trying a new idea, and add to it when something is tested or abandoned. When a file is added, removed or changes its job, or a method or setting changes, update this file.

## How it fits together

1. **The page** (GitHub Pages) fetches most data straight from the agencies. `js/app.js` starts everything and refreshes every 60 seconds while the tab is visible.
2. **The detection worker** (`js/worker/`, a browser Web Worker) finds sequences and hot zones and scores regions, off the main thread.
3. **The Cloudflare Worker** (`worker/`, at api.earthtracker.net) relays sources browsers can't read, re-checks a few buoys every minute when a big quake's wave could be reaching them (or NOAA has one in fast-recording mode), and starts the four frequent GitHub jobs. Not the same thing as number 2.
4. **GitHub jobs** (`.github/workflows/` running `tools/build-*.mjs`) do the heavy work and publish files to `data*` branches or Cloudflare R2.

The map has three modes, handled in `js/ui/map-mode.js`: **Live** (last 24 hours), **History** (every USGS M4+ since 1900) and **Research** (13 views of that record, each marked with how it held up when tested).

### Where published data comes from

| Data | Built by | When | Published to | Read by |
|---|---|---|---|---|
| `buoys.json` | `tools/build-buoys.mjs` | every 5 min | `data` branch | `js/feeds/dart-data.js`, `worker/index.js` (the tide models) |
| `gauges.json`, `gauge-ref.json` | `tools/build-gauges.mjs` | every 15 min | `data-gauges` branch | `js/feeds/gauge-data.js` (the ref file is for the job itself) |
| `magnetometers.json` | `tools/build-magnetometers.mjs` | every 15 min | `data-magnetometers` branch | `js/feeds/magnetometer-data.js` |
| `volcanoes.json` | `tools/build-volcanoes.mjs` | every 6 h | `data-volcanoes` branch | `js/feeds/volcano-data.js`, `tools/build-history.mjs` |
| `backgrounds.json`, `background.json`, `archive/` | `tools/build-background.mjs` | daily, 04:23 UTC | `data-background` branch | `js/worker/detection-worker.js` (`archive/` is for the job itself) |
| History and Research files | `tools/build-history.mjs` | daily, 05:41 UTC | Cloudflare R2, `data.earthtracker.net/history/` | `js/map/history-layer.js` and the Research layers |

The Cloudflare Worker starts the first four (`dispatchJobs`); the last two use GitHub's own schedule. The `data*` branches are one commit, force-pushed each run: never edit them or branch from them. `archive/` on `data-background` builds up day by day and is our only copy of the older quakes from Iceland, Mexico and the UK, which only publish recent days (Greece's can be fetched again, slowly). Don't delete that branch.

Most build scripts refuse to publish when a result looks wrong (too few buoys, gauges, observatories or volcanoes, or no USGS data). A failed job usually means a source was down, and the last good file stays up.

On R2, `manifest.json` is the only file that changes in place. It names the current version folder (tiles, area files, `all.bin.gz`, `replay-m5.bin.gz`; redrawn once a year) and the current `daily/<day>/` folder. It also says which Research files exist today: aftershocks, ULF, magnetic spikes and volcano unrest are left out when their source is down, and the view then says "Not published yet". The header of `tools/build-history.mjs` lists every file.

## Techniques

The settings below are in the code; change them there first, then here. Test results are the ones recorded in the code headers and the Research panels.

### Rules every method follows
- Official data is shown unchanged and labelled apart from our own work. The site's three labels are **official data**, **our counting** (plain rules on real data) and **experimental** (our models and guesses).
- A claim about what comes before quakes gets tested on the past, and the result is shown even when it fails. Nothing here predicts quakes.
- No social media or personal reports.

### Live quakes
- **Merging** (`mergeCatalogues`): two records from different agencies are the same quake within 30 s, 50 km and less than one magnitude unit. The first agency in this order wins: USGS, INGV, Iceland, GeoNet, France, Switzerland, Netherlands, UK, Canada, Japan, Greece, Mexico, India, EMSC. Records from one agency are never merged. Each quake keeps every agency's own magnitude in `cats`.
- **Refreshing:** the page refreshes every minute. USGS, EMSC and INGV are downloaded for the whole day at first and every 15 minutes, otherwise just the last hour, merged by id. The Worker's lists are read every 2 minutes, the other national networks every 5. The first list to arrive from USGS or EMSC is drawn at once. New EMSC quakes also arrive by WebSocket.
- **Depth:** shown as the agency gave it, including 0 and above sea level. A missing depth is `null` in every feed (`depthKm` in `util.js`), shown as "not given" and counted as shallow in the tsunami check. Exactly 10 km is usually a stand-in, not a measurement (USGS marks these "operator assigned"), and the live quake card and the History popup say so.
- **Wave rings:** for M2.5+ under 20 minutes old, P at 6 km/s and S at 3.5 km/s.

### Sequences (`sequences.js`)
Nearest-neighbour linking (Zaliapin and Ben-Zion): each quake is linked to the earlier one with the smallest years x km^1.6 x 10^-magnitude, if below 10^-5. Four or more linked quakes in 24 hours make a sequence. USGS M4.5+ quakes from the past week can be mainshocks.
- Aftershocks: the biggest is at least 0.6 above the next.
- Sizes rising: the newest quarter beats everything before by at least 0.5 (5+ quakes).
- Swarm: anything else. Active means 4+ quakes in the last 3 hours.

### Hot zones (`background.js`, `hot-zones.js`)
- Each agency is only compared with its own past year. Comparing one agency's quakes with another's normal makes false hot zones.
- Smallest reliably recorded size: per 1-degree block, the most common magnitude plus 0.2 (M4.5 where there are too few quakes).
- Counts: 0.2-degree cells, each tested with its 8 neighbours, over the last 3 and 24 hours.
- Hot means 4+ quakes and a chance of 1 in a million or less. The chance uses a negative binomial with the agency's own burstiness (Poisson where none could be measured), and the bar rises with the number of agencies tested there.
- Recorded test: 7 of 8 real sequences found, 3 false alarms in 48 ordinary place-days.

### Anomaly Detector (`detection-worker.js`)
Points per region, each kind of evidence counted once: seismogram trigger 45; the highest of M5.5+ in the last 2 hours 40, hot zone 35, sizes rising 30, active swarm 25; magnetic spike 35 (off by default). From 35 the status is Elevated; from 65 with two or more kinds it is Regional Coincidence. The trigger is the last 10 seconds of shaking against the 10-minute average, at 3.2 or more. Magnetic spikes are ignored when Kp is 5+, solar wind 550+ km/s or X-rays 1e-5+.

### Tsunami checks (experimental, never a warning)
A quake counts at M6.5+, 100 km deep or less, for 36 hours.
- **Travel time** (`travel-time.js`): fastest sea route (Dijkstra) over a 0.5-degree depth grid, speed = square root of gravity x depth. The arrival window is 7% early to 12% late. Until the depth file loads, plain circles at 630 to 850 km/h.
- **Buoys** (`tide.js`): a robust fit of 13 tide constituents plus slow drift to about 40 days of the buoy's own readings, leaving out the newest 3 hours, then the 2.5-hour mean removed. Alarm level: 1.3 x the buoy's 99.9th percentile, at least 3 cm. "Possible tsunami" needs two readings in a row over it after a qualifying quake's earliest arrival. NOAA's own fast-recording mode is shown as an alert by itself.
- **Fast lane** (`worker/index.js`): the Worker re-checks at most 8 buoys a minute with a compact version of that model.
- **Tide gauges** (`gauge-detect.js`): a 2-hour quadratic fit removes the tide. A wave counts if it beats 15 cm, 8 x the gauge's usual wobble and 2 x its biggest earlier wave. Gauges within 300 km pool points when their waves peak within 40 minutes; 4 points and a possible arrival time confirm, and a lone gauge can earn at most 3. Without a quake, 6 points show as unusual.
- **Wave size** (`tsunami-amplitude.js`): 11 cm x 3.25 per magnitude step above M8 x (distance / 2,000 km)^-0.4, always shown as a wide range.
- **NASA GUARDIAN:** we only copy NASA's result file for quakes in play.
- **Recorded test of the gauges:** ten tsunamis (M7.5 to 9.1) all flagged at least 2 gauges, and four ordinary days flagged 5 in total.

### History
Every USGS M4+ since 1900. Zoomed out it is pre-drawn tiles (to zoom 4), so half a million dots cost a few images; from zoom 5 it is real dots from one small file per map area. The files carry no quake ids: a click asks USGS by time. Files whose names change with their contents are cached for good; nothing loads until History or Research is opened.

### Research views

| View | Method | How it held up |
|---|---|---|
| Building up | past 10 years of independent M5+ against the place's own normal since 1900, per depth band, corrected for how complete each era's record is | Works a little |
| Aftershocks | USGS's official forecasts; the first one for each quake is scored | Works, runs high |
| Small vs large | b-value from 20 years of M4.7+, 70 km or shallower, within 150 km (Aki-Utsu), pulled toward the world's value where quakes are few | Works a little |
| Volcano unrest | M4+ within 30 km, 40 km or shallower, in 14 days, against that volcano's normal since 1973 | Works a little |
| Overdue? | years since an M7+ last reached the place (half the rupture length plus 50 km) | Didn't hold up |
| Speeding up? | whether 15 years of M5+ energy release within 200 km curves upward (curvature under 0.7) | Didn't hold up |
| Magnetic spikes | a USGS station moving 12 nT more than the middle station in an hour, Kp under 5 | Didn't hold up |
| ULF signals | nightly vertical-to-horizontal magnetic power near 0.01 Hz, 2 sigma above the past 30 quiet nights | Didn't hold up |
| Tides & full moons | the Moon's phase and the local tide at each mainshock (Schuster's test) | Too small to matter |
| Time-lapse, Cross-section, Energy over time, Analyze an area | show the record; nothing to test | Facts only |

### Volcanoes and official messages
Erupting volcanoes come from the Smithsonian; alert levels from USGS, GeoNet, JMA and PVMBG, matched to the Smithsonian's list. Tsunami messages come from NOAA, JMA and BMKG. Checked in Dec 2026 and left out: Chile's Sernageomin (fails certificate checks), Ecuador's IG-EPN (refuses automated requests), and Colombia, Mexico, Chile's SHOA, Italy's INGV-OE and Iceland's VONA feed (reports only, or out of date).

## Design

- **Dark theme only.** Colours are the variables at the top of `base.css`; map text uses the three sizes at the top of `map-controls.css` (nothing on the map smaller than `--fs-fine`, apart from small marks inside icons and charts).
- **Magnitude colours:** purple under M2.5, blue M2.5, orange M4, red M5+. History shifts them: purple M4, blue M5, orange M6, red M7+.
- **Status colours:** green normal, yellow worth a look, red alarm, grey unknown.
- **The map shows the world exactly once.** It is square on desktops and phones and 4:3 in between, and zooming out stops when the world fills its width. Data moves to the nearest copy as you pan (`wrap.js`).
- **Layout widths:** side by side above 1100 px, stacked below, one column under 700 px. Controls on the map adapt to the map's own width with container queries. `.pill-long` and `.pill-short` hold the desktop and phone wording.
- **Big or surprising things ask first:** "< M1", History and Research prompt once per visit. Tide gauges, the NASA check, the all-volcanoes layer, magnetometers and spike detection start off; spike detection is never remembered as on.
- **Every feature explains itself:** an (i) button on each layer, card and reading, and a "How well does this work?" or "What am I seeing?" note on each Research view.
- **Redraws keep open quake and buoy popups open.** The map redraws at least every minute.

## The About page (the owner's wishes; read all of this before touching or judging the page)

The same rules as in WeatherWatcher's `CLAUDE.md`. The page is `about.html`, styled by `css/about.css`.

**What it is for: it sells what we do.** It is where the owner brags about the methods behind the site. It is not documentation, not a change log and not a list of facts to keep from being false.

**Every feature has two parts, always in this order:**

1. **The simple part.** The feature's name, one short line, then one or two sentences that anyone understands at a glance. Vague is fine; no jargon and no explaining how it works.
2. **The brag.** "The method:" and one quick phrase of about ten to fifteen words, made of the real technical names of the methods we use. It should sound impressive and be exactly right. No explaining.

The model to copy (WeatherWatcher's radar map, approved by the owner):

> Storms glide across the map in one smooth motion, and new radar fades in while you watch. We add the light rain and snow radar misses, and fade echoes that don't appear to reach the ground.
>
> **The method:** GPU-accelerated semi-Lagrangian advection, motion-vector frame synthesis and sparse-tile rendering of 1 km MRMS radar.

**When something new is built or the site changes, ask two questions, not one:**

1. Is any line now untrue? Fix it.
2. **Did we build something worth bragging about that the page does not brag about?** If so, propose a new simple part and a new method phrase, without being asked. "Nothing on the page is false" is not an answer to "is the page right?".

**How to write the brag:** list the methods really used, read from the code, not from memory. Take the two to four most impressive, give each its proper technical name, and join them in one phrase with what they work on at the end. Check that every term is literally true of the code. A method another feature already brags about can be left out. A feature with no method of ours (the ruler, saved location) needs no brag.

**Wording:**

- Natural and plain, for people. No AI word salad. Every word is true. Correct comes before short: use more words only when it would otherwise be wrong.
- Say what the site does. Do not list weaknesses, limits or what it misses: a search engine quotes them as a bad review. If it cannot do something, simply do not claim it.
- No test numbers. They belong in the Research views and `docs/methods-and-results.md`. Never describe an experimental part as proven.
- Do not repeat what the site itself shows, such as the map's legend.
- Leave the entries of features that did not change alone, unless something is really wrong.
- The privacy paragraph and the safety notice stay.
- **Show the owner the new wording before pushing it:** only the wording itself, as it will read on the page, not an essay about it.

**Layout (settled with the owner, 2026-12-28):**

- Features are collapsible cards (`.fx` in `base.css`), closed until clicked. Never lay them out as open text.
- The safety notice is at the top. Every section fills the same width as that notice, one below the other. Do not cap text narrower, put sections side by side or combine them.
- Keep the top short, so the features show without scrolling on a desktop.
- Do not change the layout unless the owner asks, and then only what was asked.

## File infrastructure

- **No build for development.** `tools/stamp.mjs` makes the live copy: it adds the version to every module's address through an import map, so browsers fetch the page's code again after each deploy.
- **Small published files, not a server.** Jobs do the heavy work and publish results; the page only reads them.
- **Two places for published files:** the frequent small files go to single-commit `data*` branches so `main` stays clean; the large History files go to R2.
- **The four frequent jobs retry once on a second GitHub machine,** because some machines can't reach some agencies.
- **Fallbacks:** the quake catalogues, national networks and official tsunami messages keep their last good answer for a while, buoys load one at a time if the shared file is missing or over 2 hours old, and the tsunami front falls back to circles.
- **Security:** a Content-Security-Policy, integrity hashes on the libraries, and escaped outside text.

## Setup outside the repo

- **GitHub Pages:** Settings, Pages, Source must be "GitHub Actions". With "Deploy from a branch" the unstamped files win.
- **Cloudflare Worker `earthtracker-detector`:** to deploy, paste `worker/index.js` into the dashboard's editor (or `cd worker && npx wrangler deploy` with the real KV id in `wrangler.toml`). It needs the cron trigger `* * * * *`, the KV binding `ANOMALY_KV`, the domain `api.earthtracker.net`, and the secret `GH_TOKEN` (this repo only, Actions read and write). Without `GH_TOKEN` the four frequent jobs never start.
- **Cloudflare R2:** bucket `earthtracker-data` on the domain `data.earthtracker.net`, with a CORS rule allowing GET and HEAD from `https://earthtracker.net` and `https://www.earthtracker.net`. The repo secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` come from an R2 token with read and write on that bucket. Without them the daily History job does nothing. Cloudflare bot checks must skip `data.earthtracker.net`.

## File map

### Root
- `index.html`: the whole page. Meta tags, Content-Security-Policy, library loading, header, welcome box, map and its panels, all 13 Research view panels with their "How well does this work?" text, the feed, detector and chart cards, dialogs, and a short footer (safety notice, privacy, version, links).
- `about.html`: the About page, served at `/about`: features, sources, how it works, privacy. Plain HTML, no app code. Its wording is its own (see The About page); the safety notice and privacy paragraph are repeated in the footer of `index.html`, so change both.
- `404.html`: the not-found page; its styles are inline.
- `favicon.svg`, `favicon.ico`, `og-image-v3.png`: icons and the social sharing image.
- `robots.txt`, `CNAME`: crawler rules and the custom domain. The sitemap is made by `tools/stamp.mjs`.
- `version.json`: the site version. Bumped by the deploy workflow; don't edit it.
- `README.md`, `ROADMAP.md`, `CLAUDE.md` (this file), `.gitignore`

### `docs/`
- `methods-and-results.md`: the long record of methods, test figures and dropped ideas. Not deployed to the site.

### `css/`
Loaded by the list near the top of `index.html`; a new stylesheet must be added there. `about.html` links its own.
- `about.css`: the About page only.
- `base.css`: colours (`:root` variables), page layout, cards, header, welcome box, detector and chart cards, footer.
- `map-controls.css`: everything on the map: pills, mode switch, buttons, layers panel, History note, Research panels and cards.
- `modal.css`: dialogs, (i) buttons, location form.
- `inspector.css`: feed tabs and rows, map popups, quake and buoy cards.

### `data/`
- `bathy.bin`: ocean depth, 0.5 degree cells (NOAA ETOPO 2022), for tsunami routes.
- `us-zip.txt`: US ZIP code to location (GeoNames).
- `events.json`: an empty list that nothing reads.

### `js/`
- `app.js`: the entry point. Creates the map, charts and feed, runs the refresh loop, passes data to the detection worker, shows its result, and fills in the detector card's readings.
- `config.js`: some API addresses and thresholds. Many feeds keep their address in their own file, and the detector's points and its 12 nT spike limit are in `detection-worker.js`.
- `util.js`: `escapeHtml`, `fetchJson`, `timeAgo`, `magColor` (the live magnitude colours), `depthKm` and `depthText` (depths), `isFresh` (cache timing).
- `info-guide.js`: opens the (i) help dialog for any `data-info` button.

### `js/feeds/`: getting data
- `seismic-feeds.js`: live quakes. Fetches USGS, EMSC, INGV and GeoNet, adds the national networks, merges duplicates (`mergeCatalogues`). `fetchUSGSData` returns every catalogue, not just USGS. Also the live seismogram and plate boundaries.
- `national-quakes.js`: the 10 other national networks: Iceland, France, Switzerland, Netherlands, UK, Canada, Japan, Greece, Mexico, India.
- `live-stream.js`: new quakes pushed by EMSC's WebSocket. Reconnects by itself.
- `worker-lists.js`: one shared request to the Cloudflare Worker's `/lists` (Iceland, Mexico, India, NOAA tsunami bulletins).
- `space-mag-feeds.js`: Kp, solar X-rays, solar wind, the 8 live USGS magnetometers.
- `baseline-feeds.js`: the "24 h" button data, fetched on click.
- `miniseed.js`: decodes seismogram files.
- `dart-data.js`: buoy readings: the published file, the Worker's live overlay, and single buoys through the relay.
- `dart-stations.js`: the list of 40 DART buoys.
- `gauge-data.js`: loads the coastal tide gauge file.
- `magnetometer-data.js`: loads the worldwide magnetometer file.
- `volcano-data.js`: erupting and raised-alert volcanoes: the published file (Smithsonian and Indonesia) plus live USGS, GeoNet and JMA levels.
- `official-alerts.js`: parsers for the official volcano and tsunami messages of Japan and Indonesia, and the ranking of all official tsunami messages. NOAA's parser is in `worker/index.js`.
- `tsunami-official.js`: loads the official tsunami messages (NOAA, JMA, BMKG) for the Tsunamis tab.

### `js/analysis/`: the math, no page code
Shared between the page, the GitHub jobs and the tests. Most file headers explain the method and its test results.

Live detection:
- `sequences.js`: links quakes into swarms, aftershocks and "sizes rising".
- `hot-zones.js`: finds places busier than their own normal.
- `background.js`: works out what is normal for each place and catalogue.

Tsunami:
- `tide.js`: removes the tide from buoy readings. `worker/index.js` has a copy of parts of it.
- `gauge-detect.js`: finds tsunami-like waves in tide gauges. Used by the GitHub job and its test, not the page.
- `travel-time.js`: fastest sea routes over real ocean depth.
- `tsunami-context.js`: which quakes count (M6.5+, 100 km or shallower, last 36 hours) and when their wave would arrive.
- `tsunami-amplitude.js`: the rough wave-size guess.
- `tsunami-summary.js`: combines it all for the Tsunamis tab and its badge.

History and Research:
- `history-codec.js`: the quake file format and the dot sizes and colours, shared by the page and the tile drawing.
- `history.js`: the "Building up" trend; `poissonTail` is also used by `volcano-unrest.js`.
- `area-tools.js`: Analyze an area.
- `aftershock-forecast.js`: reads and scores USGS's aftershock forecasts.
- `bvalue.js`: Small vs large.
- `seismic-gaps.js`: Overdue?
- `acceleration.js`: Speeding up?
- `volcano-unrest.js`: Volcano unrest.
- `earth-tides.js`: Tides & full moons. Its `mainshocks` (leaves out aftershocks and foreshocks) is also used by Analyze an area and the ULF backtest.
- `mag-spikes.js`: Magnetic spikes. Also holds the list of 8 USGS magnetometer stations the live feed uses.
- `ulf.js`: ULF signals. Used by the GitHub job, backtest and test; the page only draws the results.
- `energy.js`: Energy over time.

### `js/map/`: drawing on the map
Core:
- `map-core.js`: the `SeismicMap` class: the Leaflet map, its layers and panes, popups, heat map.
- `map-layers.js`: draws quakes, wave rings, sequence and hot-zone outlines, magnetometers, plate lines, day/night.
- `map-tools.js`: scale bar, ruler, distance rings.
- `wrap.js`: keeps each item drawn once as the map wraps around the world.
- `draw-gesture.js`: drawing a line or box, for Cross-section and Analyze an area.

Live layers:
- `dart-layer.js`: tsunami buoys.
- `gauge-layer.js`: tide gauges.
- `tsunami-layer.js`: the estimated tsunami front.
- `volcano-layer.js`: volcano triangles.

History and Research (`data-rview` name in brackets):
- `history-layer.js`: History itself, its heat map, and Building up (`building`). Exports `fetchBytes`, which most other views use (`timelapse.js` has its own copy).
- `timelapse.js`: Time-lapse (`timelapse`). Also exports `CanvasLayer`, used by four other views.
- `area-layer.js`: Analyze an area (`area`).
- `cross-section.js`: Cross-section (`xsec`).
- `energy-layer.js`: Energy over time (`energy`).
- `aftershock-layer.js`: Aftershocks (`oaf`).
- `bvalue-layer.js`: Small vs large (`bvalue`).
- `seismic-gaps-layer.js`: Overdue? (`gaps`).
- `acceleration-layer.js`: Speeding up? (`accel`).
- `volcano-unrest.js`: Volcano unrest (`unrest`). Same file name as its math in `js/analysis/`.
- `tides-layer.js`: Tides & full moons (`tides`).
- `mag-spikes-layer.js`: Magnetic spikes (`magnetic`).
- `ulf-layer.js`: ULF signals (`ulf`).

### `js/ui/`: controls around the map
- `map-mode.js`: Live / History / Research switching, the Research menu, the History size pills.
- `event-list.js`: the feed (Quakes, Volcanoes, Tsunamis tabs), the live magnitude pills and the "< M1" prompt. It also decides which live quakes the map draws (`map.updateQuakes`).
- `layer-groups.js`: the Layers panel, from the `GROUPS` list.
- `controls.js`: fullscreen, heat and ruler buttons; starts the Layers panel.
- `charts.js`: the three chart cards and their 24 h views.
- `sparks.js`: the small 24 h charts for Kp and solar wind.
- `location.js`: Set location and the saved home.
- `places.js`: the quick-pick places.
- `resizer.js`: dragging the map size on desktop.

### `js/info/`: help text and cards
- `map-topics.js`: (i) help text for the map, its layers and the feed.
- `sensor-topics.js`: (i) help text for the detector and charts.
- `quake-card.js`: the live quake popup. History's popup is in `history-layer.js`.
- `aftershock-card.js`: USGS's aftershock forecast inside the quake popup, read live.
- `buoy-card.js`: the buoy popup and buoy status.
- `cluster-card.js`: sequence and hot-zone popups, and their names and colours.
- `guardian.js`: NASA GUARDIAN results on cards and in the Tsunamis tab.

### `js/worker/`: the browser's detection worker
- `detection-worker.js`: runs sequences and hot zones, computes the seismogram trigger, scores each region.
- `regions.js`: the 12 tectonic regions and `distanceKm`.

### `worker/`: the Cloudflare Worker
- `index.js`: the whole Worker in one file. Routes: `/dart/<id>`, `/buoys-live`, `/iceland`, `/mexico`, `/india`, `/tsunami-noaa`, `/lists`, `/`.
- `wrangler.toml`: its settings (runs every minute; the storage id is a placeholder).

### `tools/`: Node scripts, no packages needed
Build (run by the jobs):
- `stamp.mjs`: builds the deployable site into `_site/`.
- `build-buoys.mjs`, `build-gauges.mjs`, `build-magnetometers.mjs`, `build-volcanoes.mjs`, `build-background.mjs`, `build-history.mjs`: see the data table above.

Helpers for those scripts:
- `history-tiles.mjs`: draws the History map tiles.
- `oaf-fetch.mjs`: fetches aftershock forecasts.
- `ulf-fetch.mjs`: fetches nightly magnetic data.
- `source-history.mjs`: a year of quakes from each catalogue, for the hot-zone normals.
- `usgs-catalog.mjs`: large USGS downloads, split to fit its limit.

Tests (made-up or saved data, no network):
- `test-alerts.mjs`: official volcano and tsunami parsers (NOAA's too), and how the Tsunamis tab ranks messages.
- `test-national.mjs`: national network parsers, including the Cloudflare Worker's three.
- `test-merge.mjs`: merging duplicate quakes.
- `test-quake-refresh.mjs`: full-day and last-hour quake downloads.
- `test-sequences.mjs`: the sequence finder.
- `test-hot-zones.mjs`: normal rates and hot zones.
- `test-gauges.mjs`: the tide gauge wave detector.
- `test-history.mjs`: the History files and the Research math.
- `test-worker.mjs`: the Cloudflare Worker's buoy check. Needs saved NOAA files (see Checking work).
- `fixtures/magma-levels.html`, `fixtures/noaa-paaq.xml`, `fixtures/noaa-pheb.xml`: saved agency answers for `test-alerts.mjs`.

Backtests (score an idea against real history):
- With a workflow: `backtest-history.mjs`, `backtest-hot-zones.mjs`, `backtest-sequences.mjs`.
- Run by hand: `backtest-acceleration.mjs`, `backtest-aftershock.mjs`, `backtest-bvalue.mjs`, `backtest-magnetic.mjs`, `backtest-seismic-gaps.mjs`, `backtest-tides.mjs`, `backtest-ulf.mjs`, `backtest-volcano-unrest.mjs`.

Live checks (real agencies, run on GitHub):
- `check-alerts-live.mjs`, `check-national-live.mjs`, `check-hot-zones-sources.mjs`

### `.github/workflows/`
- `pages.yml`: deploys on every push to `main`.
- `data-job.yml`: the shared body of the four frequent data jobs; retries once on a second machine.
- `buoys.yml`, `gauges.yml`, `magnetometers.yml`, `volcanoes.yml`: those four jobs.
- `background.yml`, `history.yml`: the two daily jobs.
- `backtest-history.yml`, `backtest-hot-zones.yml`, `backtest-sequences.yml`, `check-alerts-live.yml`, `check-national-live.yml`, `check-hot-zones-sources.yml`: run by hand, or when their files change on a `claude/**` branch. They publish nothing. `history.yml` also does a trial build, without publishing, when its builder changes on such a branch.

## Things that catch people out

- **Adding or removing a quake network changes the count in the text.** "Twelve national networks" (the 10 in `national-quakes.js` plus INGV and GeoNet; fourteen catalogs with USGS and EMSC) is in `index.html` (map card, four descriptions), `about.html` ("fourteen"), `map-topics.js` and `README.md`.
- **Pushing to `main` deploys the live site** and adds a version-bump commit, so pull before the next push.
- **The Cloudflare Worker does not deploy with the site.** After changing `worker/index.js`, someone has to deploy it by hand (see Setup outside the repo).
- **Copies that must match by hand (no test checks these):**
  - `worker/index.js` repeats the tide math from `js/analysis/tide.js`, the buoy list from `js/feeds/dart-stations.js`, and the M6.5 / 100 km / 36 hour rule from `tsunami-context.js`. `guardian.js` repeats the size and depth too.
  - The magnetic spike rule is in both `detection-worker.js` and `mag-spikes.js`.
- **Copies a test does check:** the quake-linking settings in `background.js` and `sequences.js`, and the four magnitude colours in `util.js` and `history-codec.js`.
- **Six scripts in `tools/` read `worker/index.js` as text** and take its parsers out by name, including `source-history.mjs`, which the daily hot-zone job uses. Keep the line `export default {` and the parser names as they are.
- **A new outside address must be allowed in the Content-Security-Policy** in `index.html`, or the browser blocks it.
- **A new file at the root won't deploy** until it is added to the list in `tools/stamp.mjs`, which also writes the sitemap and fills in `__VERSION__`-style placeholders in `index.html` and `about.html`. A new page needs adding in all three places there. Files in `css/`, `js/` and `data/` are copied automatically.
- **The detection worker can't use the page's import map.** It adds `?v=` to its imports by hand, so the modules it loads (`regions.js`, `sequences.js`, `hot-zones.js`, `background.js`) import nothing themselves. Keep it that way: a plain import inside them would skip the version and could load an old cached file.
- **Outside text must go through `escapeHtml`** before it becomes HTML.
- **One feed failing must not stop the others.** Each feed in `app.js` runs on its own and is named in the sync badge if it fails.
- **Hot zones count every quake, aftershocks included.** The code to leave them out is still in `background.js`, but it made results worse and isn't used live.
- **Research views read live quakes from `liveQuakes` on the map, never `heatQuakes`.** `heatQuakes` holds only what the Live magnitude pill shows, so a view using it silently loses quakes on M5.0+ or "< M1".
- **Live quakes and their outlines need the class `live-quake`**, or they stay visible in History and Research.
- **Live and History use different colours.** Live is `magColor` in `util.js`; History shifts the same colours up the scale in `history-codec.js`.

## What the browser remembers

Our code sets no cookies and has no accounts. Cloudflare, in front of the site, may set its own security cookie (`cf_clearance`), so never write just "no cookies". Kept on the device: `earthtracker.home`, `earthtracker.mapsize`, `et-layers-v1` (layer switches), and whether the welcome box is open (`earthtracker.intro`). Kept until the tab closes: `earthtracker.subm1`, `earthtracker.history` (prompts already answered) and `earthtracker.research` (last view).

## Adding things

- **Map layer:** a layer in `map-core.js` (and in the list in its `rewrap()`, so it follows the map around the world), an entry in `GROUPS` (`layer-groups.js`), help text in `map-topics.js`, and its feed in `app.js`.
- **Research view:** a menu button and a `.research-body` panel in `index.html`, a layer file in `js/map/`, its setup and `show` line in `map-mode.js` (and the `clicksTaken` list there if it uses map clicks). If it makes a claim: math in `js/analysis/`, a backtest, a check in `test-history.mjs`, and the honest result in the panel and its mark. If it needs a daily file, `build-history.mjs`.
- **(i) help:** a `data-info="key"` button and a topic with that key in `map-topics.js` or `sensor-topics.js`.

## Checking work

Run the tests:

```bash
for f in tools/test-*.mjs; do node "$f" || echo "FAILED $f"; done
```

`test-worker.mjs` fails without NOAA buoy files saved in `/tmp/cmp/raw` (or a folder given as its argument) and `/tmp/cmp/buoys.json`. That is expected on a fresh checkout; the others should pass.

Preview (the footer shows "dev (unbuilt)"):

```bash
python3 -m http.server
```

Preview the built version:

```bash
node tools/stamp.mjs && cd _site && python3 -m http.server
```

The preview needs internet for Leaflet and Chart.js (unpkg.com and cdn.jsdelivr.net); without them the map doesn't start.

Useful in the address: `?debug` puts the map, feed and Research views on `window` (such as `__seismicMap`); `?historyBase=<url>` reads the History files from somewhere else.
