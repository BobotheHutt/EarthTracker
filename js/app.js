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

const map = new SeismicMap('map');
const fusion = new BrowserFusionEngine();

let latestKp = 1.0;
let latestXray = 1e-7;
let nearbyQuakes = 0;
let simTicks = 0;

setInterval(() => {
  document.getElementById('clock').textContent = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}, 1000);

const seismicChart = new Chart(document.getElementById('seismicChart'), {
  type: 'line',
  data: {
    labels: new Array(50).fill(''),
    datasets: Array.of(
      { label: 'Device MEMS Accel (m/s²)', data: new Array(50).fill(0), borderColor: '#38bdf8', tension: 0.2, pointRadius: 0 },
      { label: 'Regional Seismic Index', data: new Array(50).fill(0), borderColor: '#10b981', tension: 0.2, pointRadius: 0 }
    )
  },
  options: { animation: false, scales: { y: { min: -5, max: 5 } } }
});

const emChart = new Chart(document.getElementById('emChart'), {
  type: 'line',
  data: {
    labels: new Array(50).fill(''),
    datasets: Array.of(
      { label: 'USGS Newport Mag H-Var (nT)', data: new Array(50).fill(0), borderColor: '#f59e0b', tension: 0.2, pointRadius: 0 },
      { label: 'Ionospheric Disturbance', data: new Array(50).fill(0), borderColor: '#ef4444', tension: 0.2, pointRadius: 0 }
    )
  },
  options: { animation: false }
});

function bindToggle(id, callback) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('change', (e) => callback(e.target.checked));
}

// Map Layer Toggles
bindToggle('tog-quakes', (on) => map.setLayerVisibility('quakes', on));
bindToggle('tog-waves', (on) => map.setLayerVisibility('waves', on));
bindToggle('tog-faults', (on) => map.setLayerVisibility('faults', on));

// Sensor & Chart Toggles
bindToggle('tog-mems', (on) => {
  fusion.setSensorEnabled('mems', on);
  seismicChart.setDatasetVisibility(0, on);
  seismicChart.update();
});
bindToggle('tog-regional', (on) => {
  fusion.setSensorEnabled('regional', on);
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

function pushChart(chart, idx, val) {
  chart.data.datasets.at(idx).data.push(val);
  chart.data.datasets.at(idx).data.shift();
}

document.getElementById('sensor-perm-btn').addEventListener('click', async () => {
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    const res = await DeviceMotionEvent.requestPermission();
    if (res !== 'granted') return;
  }
  window.addEventListener('devicemotion', (e) => {
    const acc = e.acceleration || e.accelerationIncludingGravity;
    if (!acc) return;
    const mag = Math.sqrt((acc.x || 0) ** 2 + (acc.y || 0) ** 2 + (acc.z || 0) ** 2);
    fusion.pushSample('localAccel', Math.abs(mag - 9.81));
  });
  const badge = document.getElementById('mems-status');
  badge.textContent = 'LIVE (DEVICE MEMS)';
  badge.className = 'badge ok';
});

document.getElementById('sim-btn').addEventListener('click', () => {
  simTicks = 45;
});

setInterval(() => {
  let accelVal = (Math.random() - 0.5) * 0.15;
  let ionoVal = Math.log10(latestXray) + 7;

  if (simTicks > 0) {
    simTicks--;
    accelVal += Math.sin(simTicks * 1.4) * 3.8;
    ionoVal += Math.sin(simTicks * 0.6) * 2.1;
  }

  fusion.pushSample('localAccel', accelVal);
  const result = fusion.evaluate({
    nearbyQuakesCount: simTicks > 0 ? 2 : nearbyQuakes,
    kpIndex: latestKp,
    xrayFlux: latestXray
  });

  const statusEl = document.getElementById('fusion-status');
  statusEl.textContent = result.status;
  statusEl.className = `badge ${result.level === 'danger' ? 'warn' : result.level}`;
  document.getElementById('corr-list').textContent = result.signals.length ? result.signals.join(' • ') : 'None';

  pushChart(seismicChart, 0, accelVal);
  pushChart(seismicChart, 1, nearbyQuakes * 0.5);
  pushChart(emChart, 1, ionoVal);

  seismicChart.update();
  emChart.update();
}, 200);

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
  nearbyQuakes = quakes.filter(q => q.distanceKm < 500).length;

  document.getElementById('quake-list').innerHTML = quakes.slice(0, 20).map(eq => `
    <li>
      <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}
      <div style="color:#94a3b8; font-size:0.8rem;">${Math.round(eq.distanceKm)} km away | P-wave: ${eq.pWaveEtaSec}s</div>
    </li>
  `).join('');

  const latestKpObj = kpData.at(-1);
  if (latestKpObj && !isNaN(latestKpObj.kp)) {
    latestKp = latestKpObj.kp;
    const badge = document.getElementById('kp-val');
    badge.textContent = `Kp ${latestKp.toFixed(1)}`;
    badge.className = latestKp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';
  }

  latestXray = xrayFlux;
  document.getElementById('xray-val').textContent = `${xrayFlux.toExponential(1)} W/m²`;

  if (magSeries.length > 0) {
    const baseline = magSeries.at(0);
    const normalized = magSeries.map(v => v - baseline);
    normalized.forEach(v => fusion.pushSample('geomagnetic', v));
    emChart.data.datasets.at(0).data = normalized.slice(-50);
    emChart.update();
  }
}

initAllFeeds();
