const qs = new URL(import.meta.url).search;

const [
  { CONFIG },
  { fetchUSGSData, fetchIRISWaveform, fetchTectonicBoundaries },
  { fetchNOAAKpIndex, fetchNOAAXrayFlux, fetchSolarWindSpeed, fetchMagnetometerNetwork, getDartBuoyNetwork },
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
  import(`./feeds/live-stream.js${qs}`),
  import(`./map/map-core.js${qs}`),
  import(`./ui/charts.js${qs}`),
  import(`./ui/controls.js${qs}`),
  import(`./ui/event-list.js${qs}`),
  import(`./info-guide.js${qs}`)
));

const map = new SeismicMap('map', (eq) => openEventInspector(eq));
const charts = new ObservatoryCharts();
const eventList = new EventListController(map, (eq) => openEventInspector(eq));
const worker = new Worker(`./js/worker/detection-worker.js${qs}`, { type: 'module' });

let lastSyncTimestamp = null;
let currentQuakes = new Array();
let latestTelemetry = { irisWave: new Array(), magStations: new Array(), kpIndex: 1.0, xrayFlux: 1e-7, solarWindSpeed: 400 };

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
  worker.postMessage({
    quakes: currentQuakes,
    ...latestTelemetry,
    thresholds: CONFIG.thresholds
  });
}

async function refreshAllFeeds() {
  const [quakes, kpData, xrayData, solarWind, magStations, irisResult] = await Promise.all(Array.of(
    fetchUSGSData(), fetchNOAAKpIndex(), fetchNOAAXrayFlux(),
    fetchSolarWindSpeed(), fetchMagnetometerNetwork(), fetchIRISWaveform()
  ));

  currentQuakes = quakes;
  const latestKp = kpData.at(-1)?.kp || 1.0;
  latestTelemetry = {
    irisWave: irisResult.samples,
    magStations,
    kpIndex: latestKp,
    xrayFlux: xrayData.latestFlux,
    solarWindSpeed: solarWind
  };

  dispatchToWorker();
  map.updateDartBuoys(getDartBuoyNetwork(), currentQuakes);
  map.updateMagnetometers(magStations);
  map.updateSolarTerminator();

  charts.updateSeismic(currentQuakes);
  charts.updateIRIS(irisResult.samples);

  const newport = magStations.find(s => s.code === 'NEW');
  if (newport && newport.series.length > 0) charts.updateEM(newport.series.slice(-45), xrayData.series);

  const kpBadge = document.getElementById('kp-val');
  kpBadge.textContent = `Kp ${latestKp.toFixed(1)}`;
  kpBadge.className = latestKp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';

  document.getElementById('xray-val').textContent = `${xrayData.latestFlux.toExponential(1)} W/m²`;
  document.getElementById('wind-val').textContent = `${Math.round(solarWind)} km/s`;
  lastSyncTimestamp = Date.now();
}

const liveStream = new LiveSeismicStream((pushedQuake) => {
  const idx = currentQuakes.findIndex(q => q.id === pushedQuake.id);
  if (idx >= 0) currentQuakes[idx] = pushedQuake;
  else currentQuakes.unshift(pushedQuake);
  dispatchToWorker();
  charts.updateSeismic(currentQuakes);
  lastSyncTimestamp = Date.now();
});

initControls(map);
initInfoPopout();
fetchTectonicBoundaries().then(plates => map.addFaultLines(plates));
refreshAllFeeds();
liveStream.connect();
setInterval(refreshAllFeeds, 60000);
