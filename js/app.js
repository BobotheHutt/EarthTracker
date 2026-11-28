const qs = new URL(import.meta.url).search;

const [
  { CONFIG },
  { fetchUSGSData, fetchNOAAKpIndex, fetchNOAAXrayFlux, fetchMagnetometerNetwork, fetchTectonicBoundaries },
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
    fetchMagnetometerNetwork()
  ));

  const quakes = results.at(0);
  const kpData = results.at(1);
  const xrayData = results.at(2);
  const magStations = results.at(3);

  map.updateQuakes(quakes);
  map.updateMagnetometers(magStations);
  map.updateSolarTerminator();
  charts.updateSeismic(quakes);

  const listEl = document.getElementById('quake-list');
  listEl.innerHTML = '';
  quakes.slice(0, 25).forEach(eq => {
    const li = document.createElement('li');
    li.className = 'quake-item';
    const minsAgo = Math.round(eq.ageSec / 60);
    li.innerHTML = `
      <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}
      <div style="color:#94a3b8; font-size:0.8rem;">${minsAgo}m ago • ${Math.round(eq.distanceKm)} km away • Click to inspect</div>
    `;
    li.addEventListener('click', () => {
      map.focusQuake(eq);
      openEventInspector(eq);
    });
    listEl.appendChild(li);
  });

  let latestKp = 1.0;
  const latestKpObj = kpData.at(-1);
  if (latestKpObj && !isNaN(latestKpObj.kp)) {
    latestKp = latestKpObj.kp;
    const badge = document.getElementById('kp-val');
    badge.textContent = `Kp ${latestKp.toFixed(1)}`;
    badge.className = latestKp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';
  }

  document.getElementById('xray-val').textContent = `${xrayData.latestFlux.toExponential(1)} W/m²`;

  const newport = magStations.find(s => s.code === 'NEW');
  if (newport && newport.series.length > 0) {
    const slicedMag = newport.series.slice(-45);
    slicedMag.forEach(v => fusion.pushSample('geomagnetic', v));
    charts.updateEM(slicedMag, xrayData.series);
  }

  const evalResult = fusion.evaluate({
    strongQuakesCount: quakes.filter(q => q.mag >= 5.0).length,
    nearbyQuakesCount: quakes.filter(q => q.distanceKm < 500).length,
    kpIndex: latestKp,
    xrayFlux: xrayData.latestFlux
  });

  const statusEl = document.getElementById('fusion-status');
  statusEl.textContent = evalResult.status;
  statusEl.className = `badge ${evalResult.level}`;
  document.getElementById('corr-list').textContent = evalResult.signals.length ? evalResult.signals.join(' • ') : 'None';

  lastSyncTimestamp = Date.now();
}

initControls(map, charts, fusion);
initInfoPopout();
fetchTectonicBoundaries().then(plates => map.addFaultLines(plates));
refreshAllFeeds();
setInterval(refreshAllFeeds, 60000);
