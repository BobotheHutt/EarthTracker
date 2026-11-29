const qs = new URL(import.meta.url).search;

if (typeof L === 'undefined' || typeof Chart === 'undefined') {
  document.getElementById('map-sync-text').textContent = 'Failed to load map/chart libraries (CDN blocked or offline). Reload to retry.';
  throw new Error('Leaflet/Chart.js unavailable');
}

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
let lastFailed = new Array();
let refreshing = false;
let magDetectionEnabled = false; // magnetometer spike scoring is experimental, off by default
let currentQuakes = new Array();
let latestTelemetry = { irisEnvelope: new Array(), irisStation: null, magStations: new Array(), kpIndex: 1.0, xrayFlux: 1e-7, solarWindSpeed: 400 };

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
  if (refreshing) return;
  refreshing = true;
  try { await doRefresh(); } finally { refreshing = false; }
}

async function doRefresh() {
  // Each feed is isolated so one outage can't blank the whole dashboard.
  const failed = new Array();
  const safe = (name, p, fallback) => p.catch(err => { console.warn('Feed failed:', name, err); failed.push(name); return fallback; });
  const [quakes, kpData, xrayData, solarWind, magStations, irisResult, cloudData] = await Promise.all(Array.of(
    safe('Quakes', fetchUSGSData(), null), safe('Kp', fetchNOAAKpIndex(), new Array()),
    safe('X-ray', fetchNOAAXrayFlux(), { latestFlux: null, series: new Array() }),
    safe('Solar wind', fetchSolarWindSpeed(), null), safe('Magnetometers', fetchMagnetometerNetwork(), new Array()),
    safe('Seismogram', fetchIRISWaveform(), { station: 'GSN', samples: new Array(), envelope: new Array() }),
    safe('Cloud log', fetchCloudAnomalyLog(), { history: new Array(), offline: true })
  ));
  if (kpData.length === 0 && !failed.includes('Kp')) failed.push('Kp');
  if (xrayData.latestFlux === null && !failed.includes('X-ray')) failed.push('X-ray');
  if (solarWind === null && !failed.includes('Solar wind')) failed.push('Solar wind');
  if (irisResult.samples.length === 0 && !failed.includes('Seismogram')) failed.push('Seismogram');
  if (magStations.length === 0 || magStations.every(s => s.series.length === 0)) failed.push('Magnetometers');
  lastFailed = failed.filter(n => n !== 'Cloud log');

  if (quakes) {
    // Keep live-pushed quakes the REST feeds haven't caught up with yet.
    const keep = currentQuakes.filter(q => q.time > Date.now() - 600000 && !quakes.some(n => isSameEvent(n, q)));
    currentQuakes = quakes.concat(keep);
  }
  // The worker needs numbers; use quiet-sun defaults when a feed is down (UI shows "unavailable").
  const latestKp = kpData.at(-1)?.kp;
  latestTelemetry = {
    irisEnvelope: irisResult.envelope,
    irisStation: irisResult.lat == null ? null : { name: irisResult.station, lat: irisResult.lat, lon: irisResult.lon },
    magStations,
    kpIndex: Number.isFinite(latestKp) ? latestKp : 1.0,
    xrayFlux: xrayData.latestFlux ?? 1e-7,
    solarWindSpeed: solarWind ?? 400
  };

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
  if (Number.isFinite(latestKp)) {
    kpBadge.textContent = `Kp ${latestKp.toFixed(1)}`;
    kpBadge.className = latestKp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';
  } else {
    kpBadge.textContent = 'unavailable';
    kpBadge.className = 'badge';
  }

  document.getElementById('xray-val').textContent = xrayData.latestFlux === null ? 'unavailable' : `${xrayData.latestFlux.toExponential(1)} W/m²`;
  document.getElementById('wind-val').textContent = solarWind === null ? 'unavailable' : `${Math.round(solarWind)} km/s`;
  if (quakes) lastSyncTimestamp = Date.now();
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
setInterval(() => { if (!document.hidden) refreshAllFeeds(); }, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (!lastSyncTimestamp || Date.now() - lastSyncTimestamp > 60000)) refreshAllFeeds();
});
