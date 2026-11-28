import { CONFIG } from './config.js';
import { fetchUSGSData, fetchNOAAKpIndex } from './feeds.js';
import { SeismicMap } from './map.js';
import { SensorBridge } from './mqtt-bridge.js';

const map = new SeismicMap('map');

// UTC Clock
setInterval(() => {
  document.getElementById('clock').textContent = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}, 1000);

// Load Seismic Map & Feed
async function refreshSeismic() {
  const quakes = await fetchUSGSData();
  map.updateQuakes(quakes);

  const list = document.getElementById('quake-list');
  list.innerHTML = quakes.slice(0, 25).map(eq => `
    <li>
      <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}
      <div style="color:#94a3b8; font-size:0.8rem;">${Math.round(eq.distanceKm)} km away | P-wave: ${eq.pWaveEtaSec}s</div>
    </li>
  `).join('');
}

// Load NOAA Kp-Index
async function refreshSpaceWeather() {
  const kpData = await fetchNOAAKpIndex();
  const latest = kpData[kpData.length - 1];
  const badge = document.getElementById('kp-val');
  badge.textContent = `Kp ${latest.kp}`;
  badge.className = latest.kp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';
}

// Sensor Chart & Bridge
const sensorChart = new Chart(document.getElementById('sensorChart'), {
  type: 'line',
  data: {
    labels: Array(40).fill(''),
    datasets: [
      { label: 'Geophone (Z)', data: Array(40).fill(0), borderColor: '#38bdf8', tension: 0.2, pointRadius: 0 },
      { label: 'Magnetometer (nT)', data: Array(40).fill(0), borderColor: '#f59e0b', tension: 0.2, pointRadius: 0 }
    ]
  },
  options: { animation: false, scales: { y: { min: -5, max: 5 } } }
});

const bridge = new SensorBridge(
  (topic, packet) => {
    const idx = topic.includes('seismic') ? 0 : 1;
    sensorChart.data.datasets[idx].data.push(packet.val);
    sensorChart.data.datasets[idx].data.shift();
    sensorChart.update();
  },
  (status) => {
    const el = document.getElementById('mqtt-status');
    el.textContent = status.toUpperCase();
    el.className = status === 'connected' ? 'badge ok' : 'badge warn';
  }
);

document.getElementById('connect-btn').addEventListener('click', () => {
  bridge.connect(document.getElementById('broker-url').value);
});

refreshSeismic();
refreshSpaceWeather();
setInterval(refreshSeismic, 60000);
