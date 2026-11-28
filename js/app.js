const qs = new URL(import.meta.url).search;

const [
  { CONFIG },
  {
    fetchUSGSData,
    fetchNOAAKpIndex,
    fetchNOAAXrayFlux,
    fetchSolarWindSpeed,
    fetchMagnetometerNetwork,
    fetchIRISWaveform,
    getDartBuoyNetwork,
    fetchTectonicBoundaries
  },
  { SeismicMap },
  { ObservatoryCharts },
  { initControls },
  { BrowserFusionEngine },
  { initInfoPopout, openEventInspector }
] = await Promise.all(Array.of(
  import(`./config.js${qs}`),
  import(`./feeds.js${qs}`),
  import(`./map.js${qs}`),
  import(`./charts.js${qs}`),
  import(`./controls.js${qs}`),
  import(`./fusion-engine.js${qs}`),
  import(`./info-guide.js${qs}`)
));

const map = new SeismicMap('map', (eq) => openEventInspector(eq));
const charts = new ObservatoryCharts();
const fusion = new BrowserFusionEngine();

let lastSyncTimestamp = null;

setInterval(() => {
  const now = new Date();
  document.getElementById('clock').textContent = now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  if (lastSyncTimestamp) {
    const secAgo = Math.floor((Date.now() - lastSyncTimestamp) / 1000);
    const syncTimeStr = new Date(lastSyncTimestamp).toISOString().slice(11, 19);
    document.getElementById('map-sync-text').textContent = `LIVE • Synced ${syncTimeStr} UTC (${secAgo}s ago)`;
  }
}, 1000);

async function refreshAllFeeds() {
  const results = await Promise.all(Array.of(
    fetchUSGSData(),
    fetchNOAAKpIndex(),
    fetchNOAAXrayFlux(),
    fetchSolarWindSpeed(),
    fetchMagnetometerNetwork(),
    fetchIRISWaveform()
  ));

  const quakes = results.at(0);
  const kpData = results.at(1);
  const xrayData = results.at(2);
  const solarWind = results.at(3);
  const magStations = results.at(4);
  const irisWave = results.at(5);

  const evalResult = fusion.evaluateAll({
    quakes,
    irisWave,
    magStations,
    kpIndex: kpData.at(-1)?.kp || 1.0,
    xrayFlux: xrayData.latestFlux,
    solarWindSpeed: solarWind
  });

  map.updateQuakes(quakes);
  map.updateSwarms(evalResult.swarms);
  map.updateDartBuoys(getDartBuoyNetwork(), quakes);
  map.updateMagnetometers(magStations);
  map.updateSolarTerminator();

  charts.updateSeismic(quakes);
  charts.updateIRIS(irisWave);

  const listEl = document.getElementById('quake-list');
  listEl.innerHTML = '';
  quakes.slice(0, 30).forEach(eq => {
    const li = document.createElement('li');
    li.className = 'quake-item';
    const minsAgo = Math.round(eq.ageSec / 60);
    li.innerHTML = `
      <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}
      <div style="color:#94a3b8; font-size:0.8rem;">${minsAgo}m ago • ${Math.round(eq.distanceKm)} km away</div>
    `;
    li.addEventListener('click', () => {
      map.focusQuake(eq);
      openEventInspector(eq);
    });
    listEl.appendChild(li);
  });

  const latestKp = kpData.at(-1)?.kp || 1.0;
  const kpBadge = document.getElementById('kp-val');
  kpBadge.textContent = `Kp ${latestKp.toFixed(1)}`;
  kpBadge.className = latestKp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';

  document.getElementById('xray-val').textContent = `${xrayData.latestFlux.toExponential(1)} W/m²`;
  document.getElementById('wind-val').textContent = `${Math.round(solarWind)} km/s`;
  document.getElementById('stalta-val').textContent = `${evalResult.staLtaRatio.toFixed(2)} (${evalResult.swarms.length} Swarms)`;

  const newport = magStations.find(s => s.code === 'NEW');
  if (newport && newport.series.length > 0) {
    charts.updateEM(newport.series.slice(-45), xrayData.series);
  }

  const statusEl = document.getElementById('fusion-status');
  statusEl.textContent = evalResult.status;
  statusEl.className = `badge ${evalResult.level}`;
  document.getElementById('corr-list').textContent = evalResult.detections.length ? evalResult.detections.join(' • ') : 'None';

  lastSyncTimestamp = Date.now();
}

initControls(map);
initInfoPopout();
fetchTectonicBoundaries().then(plates => map.addFaultLines(plates));
refreshAllFeeds();
setInterval(refreshAllFeeds, 60000);
