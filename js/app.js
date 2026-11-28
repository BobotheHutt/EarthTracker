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
let selectedSwarmIndex = 0;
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
    if (activeSwarmsCache.length === 0) {
      listEl.innerHTML = '<li style="color:#94a3b8;">No active micro-quake swarms detected in the past 3 hours.</li>';
      return;
    }

    if (selectedSwarmIndex >= activeSwarmsCache.length) {
      selectedSwarmIndex = 0;
    }

    const activeSwarm = activeSwarmsCache.at(selectedSwarmIndex);

    // Swarm Header / Selector Banner
    const headerLi = document.createElement('li');
    headerLi.style.background = '#0f172a';
    headerLi.style.padding = '0.55rem';
    headerLi.style.borderRadius = '6px';
    headerLi.style.marginBottom = '0.4rem';

    if (activeSwarmsCache.length > 1) {
      const optionsHtml = activeSwarmsCache.map((sw, idx) =>
        `<option value="${idx}" ${idx === selectedSwarmIndex ? 'selected' : ''}>Swarm #${idx + 1}: ${sw.region} (${sw.count} quakes, Max M${sw.maxMag.toFixed(1)})</option>`
      ).join('');
      headerLi.innerHTML = `
        <div style="font-size:0.75rem; color:#c084fc; font-weight:bold; margin-bottom:0.3rem;">SELECT ACTIVE SWARM (${activeSwarmsCache.length} DETECTED):</div>
        <select id="swarm-selector" style="width:100%; background:#1e293b; color:#f8fafc; border:1px solid #475569; border-radius:4px; padding:0.35rem; font-size:0.8rem;">
          ${optionsHtml}
        </select>
      `;
    } else {
      headerLi.innerHTML = `
        <div style="font-size:0.78rem; color:#c084fc; font-weight:bold;">⚠️ ACTIVE SWARM: ${activeSwarm.region.toUpperCase()}</div>
        <div style="font-size:0.75rem; color:#94a3b8;">Showing all ${activeSwarm.count} events in cluster (Peak M${activeSwarm.maxMag.toFixed(1)})</div>
      `;
    }
    listEl.appendChild(headerLi);

    const selector = document.getElementById('swarm-selector');
    if (selector) {
      selector.addEventListener('change', (e) => {
        selectedSwarmIndex = parseInt(e.target.value, 10);
        const chosen = activeSwarmsCache.at(selectedSwarmIndex);
        if (chosen) map.focusLocation(chosen.lat, chosen.lon, 8);
        renderEventList(filteredQuakes);
      });
    }

    // List all individual earthquakes inside this single swarm
    const swarmEvents = Array.from(activeSwarm.events).sort((a, b) =>
      listSortMode === 'strongest' ? b.mag - a.mag : b.time - a.time
    );

    swarmEvents.forEach(eq => {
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
    return;
  }

  // Standard Global Quakes View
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
    if (listViewMode === 'swarms' && activeSwarmsCache.length > 0) {
      const target = activeSwarmsCache.at(selectedSwarmIndex) || activeSwarmsCache.at(0);
      map.focusLocation(target.lat, target.lon, 8);
    }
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
