import { CONFIG } from './config.js';
import { fetchUSGSData, fetchNOAAKpIndex } from './feeds.js';
import { SeismicMap } from './map.js';
import { BrowserFusionEngine } from './fusion-engine.js';

const map = new SeismicMap('map');
const fusion = new BrowserFusionEngine();

let latestKp = 1.0;
let nearbyQuakes = 0;
let simTicks = 0;

// UTC Clock
setInterval(() => {
  document.getElementById('clock').textContent = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}, 1000);

// Charts
const seismicChart = new Chart(document.getElementById('seismicChart'), {
  type: 'line',
  data: {
    labels: Array(50).fill(''),
    datasets: [
      { label: 'MEMS Accelerometer (m/s²)', data: Array(50).fill(0), borderColor: '#38bdf8', tension: 0.2, pointRadius: 0 },
      { label: 'Regional Seismic Index', data: Array(50).fill(0), borderColor: '#10b981', tension: 0.2, pointRadius: 0 }
    ]
  },
  options: { animation: false, scales: { y: { min: -5, max: 5 } } }
});

const emChart = new Chart(document.getElementById('emChart'), {
  type: 'line',
  data: {
    labels: Array(50).fill(''),
    datasets: [
      { label: 'Geomagnetic Flux (nT)', data: Array(50).fill(0), borderColor: '#f59e0b', tension: 0.2, pointRadius: 0 },
      { label: 'Ionospheric Perturbation', data: Array(50).fill(0), borderColor: '#ef4444', tension: 0.2, pointRadius: 0 }
    ]
  },
  options: { animation: false, scales: { y: { min: -5, max: 5 } } }
});

function pushChart(chart, idx, val) {
  chart.data.datasets.at(idx).data.push(val);
  chart.data.datasets.at(idx).data.shift();
}

// Enable Built-In Browser DeviceMotion Accelerometer
document.getElementById('sensor-perm-btn').addEventListener('click', async () => {
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    const res = await DeviceMotionEvent.requestPermission();
    if (res !== 'granted') return;
  }
  window.addEventListener('devicemotion', (e) => {
    const acc = e.acceleration || e.accelerationIncludingGravity;
    if (!acc) return;
    const mag = Math.sqrt((acc.x || 0) ** 2 + (acc.y || 0) ** 2 + (acc.z || 0) ** 2);
    const dynamicShake = Math.abs(mag - 9.81);
    fusion.pushSample('localAccel', dynamicShake);
  });
  const badge = document.getElementById('mems-status');
  badge.textContent = 'LIVE (DEVICE MEMS)';
  badge.className = 'badge ok';
});

// Trigger Simulated Multi-Sensor Event
document.getElementById('sim-btn').addEventListener('click', () => {
  simTicks = 45;
});

// Real-Time Browser Fusion Loop (Runs 5x per second)
setInterval(() => {
  let accelVal = (Math.random() - 0.5) * 0.15;
  let magVal = (Math.random() - 0.5) * 0.3;
  let ionoVal = (Math.random() - 0.5) * 0.2;

  if (simTicks > 0) {
    simTicks--;
    accelVal += Math.sin(simTicks * 1.4) * 3.8;
    magVal += Math.cos(simTicks * 0.8) * 2.5;
    ionoVal += Math.sin(simTicks * 0.6) * 2.1;
  }

  fusion.pushSample('localAccel', accelVal);
  fusion.pushSample('geomagnetic', magVal);

  const result = fusion.evaluate(simTicks > 0 ? 2 : nearbyQuakes, latestKp);

  const statusEl = document.getElementById('fusion-status');
  statusEl.textContent = result.status;
  statusEl.className = `badge ${result.level === 'danger' ? 'warn' : result.level}`;
  document.getElementById('corr-list').textContent = result.signals.length ? result.signals.join(' • ') : 'None';

  pushChart(seismicChart, 0, accelVal);
  pushChart(seismicChart, 1, nearbyQuakes * 0.5);
  pushChart(emChart, 0, magVal);
  pushChart(emChart, 1, ionoVal);

  seismicChart.update();
  emChart.update();
}, 200);

// Fetch Live Global USGS & NOAA Feeds
async function refreshFeeds() {
  const quakes = await fetchUSGSData();
  map.updateQuakes(quakes);
  nearbyQuakes = quakes.filter(q => q.distanceKm < 500).length;

  document.getElementById('quake-list').innerHTML = quakes.slice(0, 20).map(eq => `
    <li>
      <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}
      <div style="color:#94a3b8; font-size:0.8rem;">${Math.round(eq.distanceKm)} km away | P-wave: ${eq.pWaveEtaSec}s</div>
    </li>
  `).join('');

  const kpData = await fetchNOAAKpIndex();
  const latest = kpData.at(-1);
  if (latest && !isNaN(latest.kp)) {
    latestKp = latest.kp;
    const badge = document.getElementById('kp-val');
    badge.textContent = `Kp ${latest.kp.toFixed(1)}`;
    badge.className = latest.kp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';
  }
}

refreshFeeds();
setInterval(refreshFeeds, 60000);
