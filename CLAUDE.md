# EarthTracker

Live earthquake and geophysics map at earthtracker.net. Plain HTML, CSS and JavaScript modules: no framework, no `package.json`, no bundler. Leaflet, Leaflet.heat and Chart.js load from CDNs, pinned with integrity hashes in `index.html`.

This file says where things are and what trips people up. `README.md` has the long explanation of methods and results; `ROADMAP.md` has the principles and what is still open. When a file is added, removed or changes its job, update the file map here.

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

## File map

### Root
- `index.html`: the whole page. Meta tags, Content-Security-Policy, library loading, header, welcome box, map and its panels, all 13 Research view panels with their "How well does this work?" text, the feed, detector and chart cards, dialogs, and the footer (about, sources, how it works, privacy).
- `404.html`: the not-found page; its styles are inline.
- `favicon.svg`, `favicon.ico`, `og-image-v3.png`: icons and the social sharing image.
- `robots.txt`, `CNAME`: crawler rules and the custom domain. The sitemap is made by `tools/stamp.mjs`.
- `version.json`: the site version. Bumped by the deploy workflow; don't edit it.
- `README.md`, `ROADMAP.md`, `CLAUDE.md` (this file), `.gitignore`

### `css/`
Loaded by the list near the top of `index.html`; a new stylesheet must be added there.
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
- `util.js`: `escapeHtml`, `fetchJson`, `timeAgo`, `magColor` (the live magnitude colours), `isFresh` (cache timing).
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

- **Pushing to `main` deploys the live site** and adds a version-bump commit, so pull before the next push.
- **The Cloudflare Worker does not deploy with the site.** After changing `worker/index.js`, someone has to deploy it by hand (steps in `README.md`).
- **Copies that must match by hand (no test checks these):**
  - `worker/index.js` repeats the tide math from `js/analysis/tide.js`, the buoy list from `js/feeds/dart-stations.js`, and the M6.5 / 100 km / 36 hour rule from `tsunami-context.js`. `guardian.js` repeats the size and depth too.
  - The magnetic spike rule is in both `detection-worker.js` and `mag-spikes.js`.
- **Copies a test does check:** the quake-linking settings in `background.js` and `sequences.js`, and the four magnitude colours in `util.js` and `history-codec.js`.
- **Six scripts in `tools/` read `worker/index.js` as text** and take its parsers out by name, including `source-history.mjs`, which the daily hot-zone job uses. Keep the line `export default {` and the parser names as they are.
- **A new outside address must be allowed in the Content-Security-Policy** in `index.html`, or the browser blocks it.
- **A new file at the root won't deploy** until it is added to the list in `tools/stamp.mjs`, which also writes a one-page sitemap and fills in `__VERSION__`-style placeholders in `index.html` only. Files in `css/`, `js/` and `data/` are copied automatically.
- **The detection worker can't use the page's import map.** It adds `?v=` to its imports by hand, so the modules it loads (`regions.js`, `sequences.js`, `hot-zones.js`, `background.js`) import nothing themselves. Keep it that way: a plain import inside them would skip the version and could load an old cached file.
- **Outside text must go through `escapeHtml`** before it becomes HTML.
- **One feed failing must not stop the others.** Each feed in `app.js` runs on its own and is named in the sync badge if it fails.
- **Hot zones count every quake, aftershocks included.** The code to leave them out is still in `background.js`, but it made results worse and isn't used live.
- **Five Research views (`area`, `energy`, `gaps`, `accel`, `unrest`) add live quakes from `heatQuakes` on the map, which is already filtered by the Live magnitude pill.** With M5.0+ picked, `area` and `unrest` miss live M4 quakes; with "< M1" all five miss everything. This is a known bug: don't copy the pattern.
- **Live quakes and their outlines need the class `live-quake`**, or they stay visible in History and Research.
- **Live and History use different colours.** Live is `magColor` in `util.js`; History shifts the same colours up the scale in `history-codec.js`.

## What the browser remembers

Our code sets no cookies and has no accounts. Kept on the device: `earthtracker.home`, `earthtracker.mapsize`, `et-layers-v1` (layer switches), and the open or closed state of the welcome box and footer sections (`earthtracker.intro`, `.inside-box`, `.src-box`, `.how-box`). Kept until the tab closes: `earthtracker.subm1`, `earthtracker.history` (prompts already answered) and `earthtracker.research` (last view).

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
