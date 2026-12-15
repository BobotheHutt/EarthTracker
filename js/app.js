import { CONFIG } from './config.js';
import { fetchUSGSData, fetchIRISWaveform, fetchTectonicBoundaries, calculateDistance } from './feeds/seismic-feeds.js';
import { fetchNOAAKpIndex, fetchNOAAXrayFlux, fetchSolarWindSpeed, fetchMagnetometerNetwork, getDartBuoyNetwork } from './feeds/space-mag-feeds.js';
import { LiveSeismicStream } from './feeds/live-stream.js';
import { SeismicMap } from './map/map-core.js';
import { ObservatoryCharts } from './ui/charts.js';
import { loadVolcanoes } from './feeds/volcano-data.js';
import { loadWorldMagnetometers } from './feeds/magnetometer-data.js';
import { loadGauges } from './feeds/gauge-data.js';
import { summarize } from './analysis/tsunami-summary.js';
import { loadOfficialTsunami } from './feeds/tsunami-official.js';
import { setWorkerListsUrgent } from './feeds/worker-lists.js';
import { setGuardianData } from './info/guardian.js';
import { buoyAlerts } from './map/dart-layer.js';
import { initSparks } from './ui/sparks.js';
import { initControls } from './ui/controls.js';
import { EventListController } from './ui/event-list.js';
import { initInfoPopout } from './info-guide.js';
import { escapeHtml } from './util.js';
import { initLocation } from './ui/location.js';
import { initResizer } from './ui/resizer.js';

// index.html's import map appends ?v=<APP_VERSION> to every module URL, including this one.
const qs = new URL(import.meta.url).search;

if (typeof L === 'undefined' || typeof Chart === 'undefined') {
  document.getElementById('map-sync-text').textContent = 'Failed to load map/chart libraries (CDN blocked or offline). Reload to retry.';
  throw new Error('Leaflet/Chart.js unavailable');
}

const map = new SeismicMap('map');
const charts = new ObservatoryCharts();
const eventList = new EventListController(map);
if (new URLSearchParams(location.search).has("debug")) window.__eventList = eventList;
let latestGauges = null;
let latestOfficial = [];   // official tsunami messages (NOAA, JMA, BMKG)
// The Tsunamis tab and its badge: quakes in play, buoys and gauges that read unusual. Recomputed whenever any of them changes
// and once a minute, since the buoy statuses arrive on their own schedule.
const refreshTsunami = () => {
  try {
    const s = summarize({ quakes: currentQuakes, gauges: latestGauges, buoys: buoyAlerts(getDartBuoyNetwork(), currentQuakes), official: latestOfficial });
    eventList.updateTsunami(s);
    // NOAA's bulletins every 2 minutes instead of 5 while they matter (worker-lists.js)
    setWorkerListsUrgent(s.inPlay.length > 0 || s.officialWarning || s.officialAdvisory);
    const el = document.getElementById('tsu-val');
    if (el) { el.textContent = s.officialWarning ? 'OFFICIAL WARNING' : s.level === 'alert' ? 'LOOKS LIKE A TSUNAMI' : s.level === 'watch' ? 'WORTH A LOOK' : 'QUIET'; el.className = `badge ${s.level === 'alert' ? 'alert' : s.level === 'watch' ? 'warn' : 'ok'}`; }
  } catch (e) { console.warn('tsunami summary failed', e); }
};
setInterval(refreshTsunami, 60000);
const worker = new Worker(`./js/worker/detection-worker.js${qs}`, { type: 'module' });

let lastSyncTimestamp = null;
let lastFailed = new Array();
let refreshing = false;
let seismogramOk = false;
let seismogramTried = false; // true once the first seismogram attempt has finished
let magDetectionEnabled = false; // magnetometer spike scoring is experimental, off by default
let currentQuakes = new Array();
// Quakes below M1 are only drawn on the map, on request, and never listed in the feed or the activity chart. The background
// thread gets every magnitude: tiny quakes are counted in sequences and, where they are reliably recorded, in hot zones.
const m1Plus = () => currentQuakes.filter(q => q.mag >= 1);
let latestTelemetry = { irisEnvelope: new Array(), irisStation: null, magStations: new Array(), kpIndex: 1.0, xrayFlux: 1e-7, solarWindSpeed: 400 };
initSparks();
charts.bindRanges(() => latestTelemetry.irisStation?.name);

setInterval(() => {
  const now = new Date();
  document.getElementById('clock').textContent = now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  if (lastSyncTimestamp) {
    const secAgo = Math.floor((Date.now() - lastSyncTimestamp) / 1000);
    const syncTimeStr = new Date(lastSyncTimestamp).toISOString().slice(11, 19);
    const stale = secAgo > 180;
    const warn = lastFailed.length ? ` • ⚠ ${lastFailed.join(', ')} unavailable` : '';
    document.getElementById('map-sync-text').textContent =
      `${stale ? 'STALE' : 'LIVE'} • Synced ${syncTimeStr} UTC (${secAgo}s ago)${warn}`;
  }
}, 1000);

worker.onmessage = (e) => {
  const res = e.data;
  eventList.updateData(currentQuakes, res.sequences, res.hotZones, res.background);
  map.updateClusters(res.sequences, res.hotZones);
  document.getElementById('stalta-val').textContent = seismogramOk ? res.staLtaRatio.toFixed(2) : (seismogramTried ? 'unavailable' : 'loading…');

  const statusEl = document.getElementById('fusion-status');
  statusEl.textContent = res.status;
  statusEl.className = `badge ${res.level}`;
  statusEl.title = res.detections.length ? res.detections.join(' • ') : 'Nothing has triggered a check';
};

// The background thread recomputes hot zones on every message, and each message copies the whole quake list (thousands of
// quakes with the national networks' tiny ones). Many things ask for a message: every feed of a refresh, every live push.
// So the requests are combined into at most one message every half second, and during a refresh (after the first) the sensor
// readings (Kp, X-ray, solar wind, magnetometers, seismogram) wait for the end of the refresh instead of sending their own.
// New quakes and clicks are never held (hold: false): the quake list beside the map is redrawn from the thread's answer.
// The first load isn't held back either, so sequences and hot zones show as soon as the first quakes are in.
let dispatchTimer = null, dispatchHeld = false, firstRefreshDone = false;
function dispatchToWorker({ hold = true } = {}) {
  if (refreshing && firstRefreshDone && hold) { dispatchHeld = true; return; }
  if (!dispatchTimer) dispatchTimer = setTimeout(sendToWorker, 500);
}
function sendToWorker() {
  dispatchTimer = null; dispatchHeld = false;   // this message carries the latest sensor readings too
  // ageSec is computed at fetch time; refresh it for anything that still reads it.
  currentQuakes.forEach(q => { q.ageSec = Math.max(0, (Date.now() - q.time) / 1000); });
  const apis = { background: CONFIG.apis.background, usgsContext: CONFIG.apis.usgsContext };
  worker.postMessage({ quakes: currentQuakes, ...latestTelemetry, magDetectionEnabled, thresholds: CONFIG.thresholds, apis });
}

async function refreshAllFeeds() {
  if (refreshing) return;
  refreshing = true;
  try { await doRefresh(); } finally {
    refreshing = false; firstRefreshDone = true;
    if (dispatchHeld) { dispatchHeld = false; dispatchToWorker(); }
  }
}

// Every feed renders the moment it arrives, so one slow or failing source never holds up the rest.
let xraySeries = new Array();
let newportSeries = new Array();

function updateEmChart() {
  if (newportSeries.length > 0) charts.updateEM(newportSeries.slice(-45), xraySeries);
}

// Called with the merged quakes. On the first load also as the catalogues arrive, so the map fills in within a second or two
// instead of waiting for the slowest agency; after that each refresh keeps the map as it is until the full list is in
// (drawing a partial list would make the slower agencies' quakes blink out every minute).
let quakesLoaded = false;
function applyQuakes(quakes) {
  quakesLoaded = true;
  // Keep live-pushed quakes the REST feeds haven't caught up with yet.
  const keep = currentQuakes.filter(q => q.time > Date.now() - 600000 && !quakes.some(n => isSameEvent(n, q)));
  currentQuakes = quakes.concat(keep);
  dispatchToWorker({ hold: false });
  map.updateDartBuoys(getDartBuoyNetwork(), currentQuakes);
  map.updateTsunamiBands(currentQuakes);
  map.updateSolarTerminator();
  setTimeout(refreshTsunami, 1500);
  charts.updateSeismic(m1Plus());
  lastSyncTimestamp = Date.now();
}

async function doRefresh() {
  const failed = new Set();
  const feed = (name, promise, apply) => promise
    .then(apply)
    .catch(err => { console.warn('Feed failed:', name, err); failed.add(name); });

  await Promise.allSettled(Array.of(
    feed('Quakes', fetchUSGSData(quakesLoaded ? null : applyQuakes), applyQuakes),

    feed('Volcanoes', loadVolcanoes(), (data) => {
      map.updateVolcanoes(data); eventList.updateVolcanoes(data);
      const eIds = new Set(data.elevated.map(e => Number(e.id)));
      const n = data.elevated.length + data.ongoing.filter(o => !eIds.has(Number(o.id))).length;
      const el = document.getElementById('volc-val'); if (el) el.textContent = `${n} active`;
    }),

    feed('Kp', fetchNOAAKpIndex(), (kpData) => {
      const kp = kpData.at(-1)?.kp;
      const badge = document.getElementById('kp-val');
      if (!Number.isFinite(kp)) { badge.textContent = 'unavailable'; badge.className = 'badge'; failed.add('Kp'); return; }
      latestTelemetry.kpIndex = kp;
      badge.textContent = `Kp ${kp.toFixed(1)}`;
      badge.className = kp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';
      dispatchToWorker();
    }),

    feed('X-ray', fetchNOAAXrayFlux(), (xray) => {
      const el = document.getElementById('xray-val');
      if (xray.latestFlux === null) { el.textContent = 'unavailable'; failed.add('X-ray'); return; }
      latestTelemetry.xrayFlux = xray.latestFlux;
      el.textContent = `${xray.latestFlux.toExponential(1)} W/m²`;
      xraySeries = xray.series;
      updateEmChart();
      dispatchToWorker();
    }),

    feed('Solar wind', fetchSolarWindSpeed(), (speed) => {
      const el = document.getElementById('wind-val');
      if (speed === null) { el.textContent = 'unavailable'; failed.add('Solar wind'); return; }
      latestTelemetry.solarWindSpeed = speed;
      el.textContent = `${Math.round(speed)} km/s`;
      dispatchToWorker();
    }),

    feed('Magnetometers', fetchMagnetometerNetwork(), (stations) => {
      if (stations.length === 0 || stations.every(s => s.series.length === 0)) { failed.add('Magnetometers'); return; }
      latestTelemetry.magStations = stations;
      map.updateMagnetometers(stations);
      newportSeries = stations.find(s => s.code === 'NEW')?.series || new Array();
      updateEmChart();
      dispatchToWorker();
    }),

    feed('Tsunami bulletins', loadOfficialTsunami(), (list) => { latestOfficial = list; refreshTsunami(); }),

    feed('Sea-level gauges', loadGauges(), (data) => { latestGauges = data; setGuardianData(data.guardian); map.updateGauges(data); refreshTsunami(); }),

    feed('World magnetometers', loadWorldMagnetometers(), (stations) => map.updateWorldMagnetometers(stations)),

    feed('Seismogram', fetchIRISWaveform(), (iris) => {
      seismogramTried = true;
      seismogramOk = iris.samples.length > 0;
      if (!seismogramOk) { failed.add('Seismogram'); latestTelemetry.irisEnvelope = new Array(); dispatchToWorker(); return; }
      latestTelemetry.irisEnvelope = iris.envelope;
      latestTelemetry.irisStation = { name: iris.station, lat: iris.lat, lon: iris.lon };
      charts.updateIRIS(iris.samples, iris.station);
      dispatchToWorker();
    })
  ));

  lastFailed = Array.from(failed);
}

function isSameEvent(a, b) {
  return a.id === b.id || (Math.abs(a.time - b.time) < 30000 && Math.abs(a.mag - b.mag) < 1 && calculateDistance(a.lat, a.lon, b.lat, b.lon) < 50);
}

const liveStream = new LiveSeismicStream((pushedQuake) => {
  const idx = currentQuakes.findIndex(q => isSameEvent(q, pushedQuake));
  if (idx >= 0) {
    // Only an EMSC record is updated by an EMSC push. A USGS or GeoNet record of the same quake is kept: it carries the
    // tsunami flag, PAGER level, felt reports and the id the GUARDIAN data is stored under, which the push doesn't have.
    if (!String(currentQuakes[idx].id).startsWith('emsc-')) return;
    currentQuakes[idx] = pushedQuake;
  } else currentQuakes.unshift(pushedQuake);
  dispatchToWorker({ hold: false });
  charts.updateSeismic(m1Plus());
  lastSyncTimestamp = Date.now();
});

initControls(map, (on) => { magDetectionEnabled = on; dispatchToWorker({ hold: false }); });   // a click: answer now
initInfoPopout();
initLocation(map);
initResizer();
fetchTectonicBoundaries().then(plates => map.addFaultLines(plates));
refreshAllFeeds();
liveStream.connect();
setInterval(() => { if (!document.hidden) refreshAllFeeds(); }, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (!lastSyncTimestamp || Date.now() - lastSyncTimestamp > 60000)) refreshAllFeeds();
});
