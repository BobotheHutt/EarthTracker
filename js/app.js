import { CONFIG } from './config.js';
import {
  fetchUSGSData,
  fetchNOAAKpIndex,
  fetchNOAAXrayFlux,
  fetchUSGSMagnetometer,
  fetchTectonicBoundaries
} from './feeds.js';
import { SeismicMap } from './map.js';
import { BrowserFusionEngine } from './fusion-engine.js';
import { initInfoPopout } from './info-guide.js';

const map = new SeismicMap('map');
const fusion = new BrowserFusionEngine();

let lastSyncTimestamp = null;

// UTC Clock & Map Live Sync Counter
setInterval(() => {
  const now = new Date();
  document.getElementById('clock').textContent = now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  if (lastSyncTimestamp) {
    const secAgo = Math.floor((Date.now() - lastSyncTimestamp) / 1000);
    const syncTimeStr = new Date(lastSyncTimestamp).toISOString().slice(11, 19);
    document.getElementById('map-sync-text').textContent = `LIVE • Synced ${syncTimeStr} UTC (${secAgo}s ago)`;
  }
}, 1000);

// Top-Right Map Settings Dropdown Toggle
const settingsBtn = document.getElementById('settings-toggle-btn');
const settingsMenu = document.getElementById('settings-menu');
settingsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  settingsMenu.classList.toggle('open');
});
document.addEventListener('click', (e) => {
  if (!settingsMenu.contains(e.target) && e.target !== settingsBtn) {
    settingsMenu.classList.remove('open');
  }
});

// Fullscreen Map Toggle
const fullscreenBtn = document.getElementById('fullscreen-btn');
const mapWrapper = document.querySelector('.map-wrapper');

fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    mapWrapper.requestFullscreen().catch(err => console.warn('Fullscreen blocked:', err));
  } else {
    document.exitFullscreen();
  }
});

document.addEventListener('fullscreenchange', () => {
  const isFull = Boolean(document.fullscreenElement);
  fullscreenBtn.textContent = isFull ? '✕ Exit Fullscreen' : '⛶ Fullscreen';
  map.map.invalidateSize({ animate: false });
  setTimeout(() => map.map.invalidateSize({ animate: false }), 250);
});

// Chart 1: 24-Hour Global Seismic Activity (Hourly Count & Peak Mag)
const seismicChart = new Chart(document.getElementById('seismicChart'), {
  type: 'bar',
  data: {
    labels: new Array(24).fill(''),
    datasets: Array.of(
      { label: 'Quakes / Hour', data: new Array(24).fill(0), backgroundColor: 'rgba(56, 189, 248, 0.6)', yAxisID: 'y' },
      { label: 'Peak Magnitude', data: new Array(24).fill(0), type: 'line', borderColor: '#f59e0b', yAxisID: 'y1', tension: 0.3, pointRadius: 2 }
    )
  },
  options: {
    animation: false,
    scales: {
      y: { type: 'linear', position: 'left', beginAtZero: true, ticks: { color: '#38bdf8', precision: 0 } },
      y1: { type: 'linear', position: 'right', min: 2, max: 8, grid: { drawOnChartArea: false }, ticks: { color: '#f59e0b' } }
    }
  }
});

// Chart 2: Geomagnetic & Ionospheric Dual-Axis Chart
const emChart = new Chart(document.getElementById('emChart'), {
  type: 'line',
  data: {
    labels: new Array(40).fill(''),
    datasets: Array.of(
      { label: 'USGS Newport Mag H-Var (nT)', data: new Array(40).fill(0), borderColor: '#f59e0b', yAxisID: 'y', tension: 0.2, pointRadius: 0 },
      { label: 'GOES Ionospheric Index', data: new Array(40).fill(0), borderColor: '#ef4444', yAxisID: 'y1', tension: 0.2, pointRadius: 0 }
    )
  },
  options: {
    animation: false,
    scales: {
      y: { type: 'linear', position: 'left', ticks: { color: '#f59e0b' } },
      y1: { type: 'linear', position: 'right', min: -2, max: 3, grid: { drawOnChartArea: false }, ticks: { color: '#ef4444' } }
    }
  }
});

function bindToggle(id, callback) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('change', (e) => callback(e.target.checked));
}

bindToggle('tog-quakes', (on) => map.setLayerVisibility('quakes', on));
bindToggle('tog-waves', (on) => map.setLayerVisibility('waves', on));
bindToggle('tog-faults', (on) => map.setLayerVisibility('faults', on));
bindToggle('tog-seismic-rate', (on) => {
  fusion.setSensorEnabled('seismicRate', on);
  seismicChart.setDatasetVisibility(0, on);
  seismicChart.setDatasetVisibility(1, on);
  seismicChart.update();
});
bindToggle('tog-mag', (on) => {
  fusion.setSensorEnabled('mag', on);
  emChart.setDatasetVisibility(0, on);
  emChart.update();
});
bindToggle('tog-iono', (on) => {
  fusion.setSensorEnabled('iono', on);
  emChart.setDatasetVisibility(1, on);
  emChart.update();
});
bindToggle('tog-kp', (on) => {
  fusion.setSensorEnabled('kp', on);
});

async function initAllFeeds() {
  const plates = await fetchTectonicBoundaries();
  map.addFaultLines(plates);

  await refreshAllFeeds();
  setInterval(refreshAllFeeds, 60000);
}

async function refreshAllFeeds() {
  const results = await Promise.all(Array.of(
    fetchUSGSData(),
    fetchNOAAKpIndex(),
    fetchNOAAXrayFlux(),
    fetchUSGSMagnetometer()
  ));

  const quakes = results.at(0);
  const kpData = results.at(1);
  const xrayFlux = results.at(2);
  const magSeries = results.at(3);

  map.updateQuakes(quakes);

  const nearbyQuakesCount = quakes.filter(q => q.distanceKm < 500).length;
  const strongQuakesCount = quakes.filter(q => q.mag >= 5.0).length;

  // Populate 24-hour hourly buckets for Chart 1
  const now = Date.now();
  const counts = new Array(24).fill(0);
  const peaks = new Array(24).fill(null);
  const labels = new Array(24).fill('');

  for (let i = 0; i < 24; i++) {
    const hrsAgo = 23 - i;
    labels[i] = `-${hrsAgo}h`;
  }

  quakes.forEach(eq => {
    const hrsAgo = Math.floor((now - eq.time) / 3600000);
    if (hrsAgo >= 0 && hrsAgo < 24) {
      const idx = 23 - hrsAgo;
      counts[idx]++;
      if (peaks[idx] === null || eq.mag > peaks[idx]) {
        peaks[idx] = eq.mag;
      }
    }
  });

  seismicChart.data.labels = labels;
  seismicChart.data.datasets.at(0).data = counts;
  seismicChart.data.datasets.at(1).data = peaks;
  seismicChart.update();

  document.getElementById('quake-list').innerHTML = quakes.slice(0, 20).map(eq => `
    <li>
      <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}
      <div style="color:#94a3b8; font-size:0.8rem;">${Math.round(eq.distanceKm)} km away | P-wave: ${eq.pWaveEtaSec}s</div>
    </li>
  `).join('');

  let latestKp = 1.0;
  const latestKpObj = kpData.at(-1);
  if (latestKpObj && !isNaN(latestKpObj.kp)) {
    latestKp = latestKpObj.kp;
    const badge = document.getElementById('kp-val');
    badge.textContent = `Kp ${latestKp.toFixed(1)}`;
    badge.className = latestKp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';
  }

  document.getElementById('xray-val').textContent = `${xrayFlux.toExponential(1)} W/m²`;
  const ionoIndex = Math.log10(xrayFlux) + 7;

  if (magSeries.length > 0) {
    const baseline = magSeries.at(0);
    const normalized = magSeries.map(v => v - baseline).slice(-40);
    normalized.forEach(v => fusion.pushSample('geomagnetic', v));
    emChart.data.datasets.at(0).data = normalized;
    emChart.data.datasets.at(1).data = new Array(normalized.length).fill(ionoIndex);
    emChart.update();
  }

  const evalResult = fusion.evaluate({
    strongQuakesCount,
    nearbyQuakesCount,
    kpIndex: latestKp,
    xrayFlux
  });

  const statusEl = document.getElementById('fusion-status');
  statusEl.textContent = evalResult.status;
  statusEl.className = `badge ${evalResult.level}`;
  document.getElementById('corr-list').textContent = evalResult.signals.length ? evalResult.signals.join(' • ') : 'None';

  lastSyncTimestamp = Date.now();
}

initInfoPopout();
initAllFeeds();
