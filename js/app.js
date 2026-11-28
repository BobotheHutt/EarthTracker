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
let allQuakesCache = new Array();
let activeSwarmsCache = new Array();
let minMagFilter = 1.0;
let listViewMode = 'global'; // 'global' or 'swarms'
let listSortMode = 'recent'; // 'recent' or 'strongest'

setInterval(() => {
  const now = new Date();
  document.getElementById('clock').textContent = now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  if (lastSyncTimestamp) {
    const secAgo = Math.floor((Date.now() - lastSyncTimestamp) / 1000);
    const syncTimeStr = new Date(lastSyncTimestamp).toISOString().slice(11, 19);
    document.getElementById('map-sync-text').textContent = `LIVE • Synced ${syncTimeStr} UTC (${secAgo}s ago)`;
  }
}, 1000);

function applyQuakeFiltersAndRender() {
  const filteredQuakes = allQuakesCache.filter(q => q.mag >= minMagFilter);
  map.updateQuakes(filteredQuakes);
  renderEventList(filteredQuakes);
}

function renderEventList(filteredQuakes) {
  const listEl = document.getElementById('quake-list');
  listEl.innerHTML = '';

  if (listViewMode === 'swarms') {
    const sortedSwarms = Array.from(activeSwarmsCache).sort((a, b) =>
      listSortMode === 'strongest' ? b.maxMag - a.maxMag : b.latestTime - a.latestTime
    );

    if (sortedSwarms.length === 0) {
      listEl.innerHTML = '<li style="color:#94a3b8;">No active micro-quake swarms detected in the past 3 hours.</li>';
      return;
    }

    sortedSwarms.forEach(sw => {
      const li = document.createElement('li');
      li.className = 'quake-item';
      const minsAgo = Math.round((Date.now() - sw.latestTime) / 60000);
      li.innerHTML = `
        <strong style="color:#c084fc;">⚠️ ${sw.count} Quakes (Peak M${sw.maxMag.toFixed(1)})</strong>
        <div style="font-size:0.85rem;">${sw.place}</div>
        <div style="color:#94a3b8; font-size:0.78rem;">Latest ${minsAgo}m ago • Click to fly to swarm</div>
      `;
      li.addEventListener('click', () => map.focusLocation(sw.lat, sw.lon, 8));
      listEl.appendChild(li);
    });
    return;
  }

  const sortedQuakes = Array.from(filteredQuakes).sort((a, b) =>
    listSortMode === 'strongest' ? b.mag - a.mag : b.time - a.time
  );

  sortedQuakes.slice(0, 35).forEach(eq => {
    const li = document.createElement('li');
    li.className = 'quake-item';
    const minsAgo = Math.round(eq.ageSec / 60);
    li.innerHTML = `
      <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}
      <div style="color:#94a3b8; font-size:0.8rem;">${minsAgo}m ago • Depth: ${eq.depth.toFixed(1)} km</div>
    `;
    li.addEventListener('click', () => {
      map.focusQuake(eq);
      openEventInspector(eq);
    });
    listEl.appendChild(li);
  });
}

// Always-Visible Map Magnitude Filter Buttons
document.querySelectorAll('.mag-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mag-pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    minMagFilter = parseFloat(btn.getAttribute('data-mag'));
    applyQuakeFiltersAndRender();
  });
});

// List View Mode & Sort Buttons
document.querySelectorAll('[data-view]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    listViewMode = btn.getAttribute('data-view');
    applyQuakeFiltersAndRender();
  });
});

document.querySelectorAll('[data-sort]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-sort]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    listSortMode = btn.getAttribute('data-sort');
    applyQuakeFiltersAndRender();
  });
});

async function refreshAllFeeds() {
  const results = await Promise.all(Array.of(
    fetchUSGSData(),
    fetchNOAAKpIndex(),
    fetchNOAAXrayFlux(),
    fetchSolarWindSpeed(),
    fetchMagnetometerNetwork(),
    fetchIRISWaveform()
  ));

  allQuakesCache = results.at(0);
  const kpData = results.at(1);
  const xrayData = results.at(2);
  const solarWind = results.at(3);
  const magStations = results.at(4);
  const irisResult = results.at(5);

  const evalResult = fusion.evaluateAll({
    quakes: allQuakesCache,
    irisWave: irisResult.samples,
    magStations,
    kpIndex: kpData.at(-1)?.kp || 1.0,
    xrayFlux: xrayData.latestFlux,
    solarWindSpeed: solarWind
  });

  activeSwarmsCache = evalResult.swarms;

  applyQuakeFiltersAndRender();
  map.updateSwarms(activeSwarmsCache);
  map.updateDartBuoys(getDartBuoyNetwork(), allQuakesCache);
  map.updateMagnetometers(magStations);
  map.updateSolarTerminator();

  charts.updateSeismic(allQuakesCache);
  charts.updateIRIS(irisResult.samples);

  const latestKp = kpData.at(-1)?.kp || 1.0;
  const kpBadge = document.getElementById('kp-val');
  kpBadge.textContent = `Kp ${latestKp.toFixed(1)}`;
  kpBadge.className = latestKp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';

  document.getElementById('xray-val').textContent = `${xrayData.latestFlux.toExponential(1)} W/m²`;
  document.getElementById('wind-val').textContent = `${Math.round(solarWind)} km/s`;
  document.getElementById('stalta-val').textContent = `${evalResult.staLtaRatio.toFixed(2)} (${activeSwarmsCache.length} Swarms)`;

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
