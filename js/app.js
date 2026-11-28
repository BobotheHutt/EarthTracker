const qs = new URL(import.meta.url).search;

const [
  { CONFIG },
  { fetchUSGSData, fetchIRISWaveform, fetchTectonicBoundaries, calculateDistance },
  { fetchNOAAKpIndex, fetchNOAAXrayFlux, fetchSolarWindSpeed, fetchMagnetometerNetwork, getDartBuoyNetwork },
  { fetchCloudAnomalyLog },
  { LiveSeismicStream },
  { SeismicMap },
  { ObservatoryCharts },
  { initControls },
  { EventListController },
  { initInfoPopout, openEventInspector }
] = await Promise.all(Array.of(
  import(`./config.js${qs}`),
  import(`./feeds/seismic-feeds.js${qs}`),
  import(`./feeds/space-mag-feeds.js${qs}`),
  import(`./feeds/cloud-log.js${qs}`),
  import(`./feeds/live-stream.js${qs}`),
  import(`./map/map-core.js${qs}`),
  import(`./ui/charts.js${qs}`),
  import(`./ui/controls.js${qs}`),
  import(`./ui/event-list.js${qs}`),
  import(`./info-guide.js${qs}`)
));

const { escapeHtml } = await import('./util.js');

const map = new SeismicMap('map', (eq) => openEventInspector(eq));
const charts = new ObservatoryCharts();
const eventList = new EventListController(map, (eq) => openEventInspector(eq));
const worker = new Worker(`./js/worker/detection-worker.js${qs}`, { type: 'module' });

let lastSyncTimestamp = null;
let magDetectionEnabled = false; // magnetometer spike scoring is experimental, off by default
let currentQuakes = new Array();
let latestTelemetry = { irisEnvelope: new Array(), irisStation: null, magStations: new Array(), kpIndex: 1.0, xrayFlux: 1e-7, solarWindSpeed: 400 };

setInterval(() => {
  const now = new Date();
  document.getElementById('clock').textContent = now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  if (lastSyncTimestamp) {
    const secAgo = Math.floor((Date.now() - lastSyncTimestamp) / 1000);
    const syncTimeStr = new Date(lastSyncTimestamp).toISOString().slice(11, 19);
    document.getElementById('map-sync-text').textContent = `LIVE • Synced ${syncTimeStr} UTC (${secAgo}s ago)`;
  }
}, 1000);

worker.onmessage = (e) => {
  const res = e.data;
  eventList.updateData(currentQuakes, res.swarms);
  map.updateSwarms(res.swarms);
  document.getElementById('stalta-val').textContent = `${res.staLtaRatio.toFixed(2)} (${res.swarms.length} Swarms)`;

  const statusEl = document.getElementById('fusion-status');
  statusEl.textContent = res.status;
  statusEl.className = `badge ${res.level}`;
  document.getElementById('corr-list').textContent = res.detections.length ? res.detections.join(' • ') : 'None';
};

function dispatchToWorker() {
  // ageSec is computed at fetch time; refresh it so swarm/major-quake windows stay accurate.
  currentQuakes.forEach(q => { q.ageSec = Math.max(0, (Date.now() - q.time) / 1000); });
  worker.postMessage({ quakes: currentQuakes, ...latestTelemetry, magDetectionEnabled, thresholds: CONFIG.thresholds });
}

function renderCloudLog(cloudData) {
  const listEl = document.getElementById('cloud-log-list');
  if (!listEl) return;
  const items = cloudData?.history || new Array();
  if (cloudData?.offline) {
    listEl.innerHTML = '<li style="color:#94a3b8; font-size:0.8rem;">Cloud worker log unavailable (api.earthtracker.net not reachable).</li>';
    return;
  }
  if (items.length === 0) {
    listEl.innerHTML = '<li style="color:#94a3b8; font-size:0.8rem;">No regional anomalies logged in past 24h.</li>';
    return;
  }
  listEl.innerHTML = items.slice(0, 8).map(item => {
    const tStr = new Date(item.timestamp).toISOString().slice(11, 16) + ' UTC';
    return `<li style="font-size:0.8rem; padding:0.35rem 0;"><strong style="color:#fcd34d;">${escapeHtml(tStr)}</strong> — ${escapeHtml(item.summary)}</li>`;
  }).join('');
}

async function refreshAllFeeds() {
  // Each feed is isolated so one outage can't blank the whole dashboard.
  const safe = (p, fallback) => p.catch(err => { console.warn('Feed failed:', err); return fallback; });
  const [quakes, kpData, xrayData, solarWind, magStations, irisResult, cloudData] = await Promise.all(Array.of(
    safe(fetchUSGSData(), null), safe(fetchNOAAKpIndex(), new Array()),
    safe(fetchNOAAXrayFlux(), { latestFlux: 1e-7, series: new Array() }),
    safe(fetchSolarWindSpeed(), 400), safe(fetchMagnetometerNetwork(), new Array()),
    safe(fetchIRISWaveform(), { station: 'GSN', samples: new Array(), envelope: new Array() }),
    safe(fetchCloudAnomalyLog(), { history: new Array(), offline: true })
  ));

  if (quakes) {
    // Keep live-pushed quakes the REST feeds haven't caught up with yet.
    const keep = currentQuakes.filter(q => q.time > Date.now() - 600000 && !quakes.some(n => isSameEvent(n, q)));
    currentQuakes = quakes.concat(keep);
  }
  const latestKp = kpData.at(-1)?.kp || 1.0;
  latestTelemetry = { irisEnvelope: irisResult.envelope, irisStation: irisResult.lat == null ? null : { name: irisResult.station, lat: irisResult.lat, lon: irisResult.lon }, magStations, kpIndex: latestKp, xrayFlux: xrayData.latestFlux, solarWindSpeed: solarWind };

  dispatchToWorker();
  renderCloudLog(cloudData);
  map.updateDartBuoys(getDartBuoyNetwork(), currentQuakes);
  map.updateMagnetometers(magStations);
  map.updateSolarTerminator();
  charts.updateSeismic(currentQuakes);
  charts.updateIRIS(irisResult.samples, irisResult.station);

  const newport = magStations.find(s => s.code === 'NEW');
  if (newport && newport.series.length > 0) charts.updateEM(newport.series.slice(-45), xrayData.series);

  const kpBadge = document.getElementById('kp-val');
  kpBadge.textContent = `Kp ${latestKp.toFixed(1)}`;
  kpBadge.className = latestKp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';

  document.getElementById('xray-val').textContent = `${xrayData.latestFlux.toExponential(1)} W/m²`;
  document.getElementById('wind-val').textContent = `${Math.round(solarWind)} km/s`;
  lastSyncTimestamp = Date.now();
}

function isSameEvent(a, b) {
  return a.id === b.id || (Math.abs(a.time - b.time) < 30000 && calculateDistance(a.lat, a.lon, b.lat, b.lon) < 50);
}

const liveStream = new LiveSeismicStream((pushedQuake) => {
  const idx = currentQuakes.findIndex(q => isSameEvent(q, pushedQuake));
  if (idx >= 0) currentQuakes[idx] = pushedQuake;
  else currentQuakes.unshift(pushedQuake);
  dispatchToWorker();
  charts.updateSeismic(currentQuakes);
  lastSyncTimestamp = Date.now();
});

initControls(map, (on) => { magDetectionEnabled = on; dispatchToWorker(); });
initInfoPopout();
fetchTectonicBoundaries().then(plates => map.addFaultLines(plates));
refreshAllFeeds();
liveStream.connect();
setInterval(refreshAllFeeds, 60000);
