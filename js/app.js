import { CONFIG } from './config.js';
import { fetchUSGSData, fetchNOAAKpIndex } from './feeds.js';
import { SeismicMap } from './map.js';
import { SensorBridge } from './mqtt-bridge.js';

const map = new SeismicMap('map');

// UTC Atomic Clock
setInterval(() => {
  document.getElementById('clock').textContent = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}, 1000);

// 1. Fast Seismic & Infrasound Chart
const seismicChart = new Chart(document.getElementById('seismicChart'), {
  type: 'line',
  data: {
    labels: Array(50).fill(''),
    datasets: [
      { label: 'Geophone (mm/s)', data: Array(50).fill(0), borderColor: '#38bdf8', tension: 0.2, pointRadius: 0 },
      { label: 'MEMS Accel (g)', data: Array(50).fill(0), borderColor: '#10b981', tension: 0.2, pointRadius: 0 },
      { label: 'Infrasound (Pa)', data: Array(50).fill(0), borderColor: '#a855f7', tension: 0.2, pointRadius: 0 }
    ]
  },
  options: { animation: false, scales: { y: { min: -5, max: 5 } } }
});

// 2. Electromagnetic & VLF Chart
const emChart = new Chart(document.getElementById('emChart'), {
  type: 'line',
  data: {
    labels: Array(50).fill(''),
    datasets: [
      { label: 'Magnetometer (nT)', data: Array(50).fill(0), borderColor: '#f59e0b', tension: 0.2, pointRadius: 0 },
      { label: 'VLF 24kHz (dB)', data: Array(50).fill(0), borderColor: '#ef4444', tension: 0.2, pointRadius: 0 }
    ]
  },
  options: { animation: false, scales: { y: { min: -5, max: 5 } } }
});

function pushSample(chart, datasetIndex, val) {
  chart.data.datasets.at(datasetIndex).data.push(val);
  chart.data.datasets.at(datasetIndex).data.shift();
}

// Live Hardware MQTT Bridge
const bridge = new SensorBridge(
  (topic, packet) => {
    if (topic.includes('geophone')) pushSample(seismicChart, 0, packet.val);
    if (topic.includes('accel')) pushSample(seismicChart, 1, packet.val);
    if (topic.includes('infrasound')) pushSample(seismicChart, 2, packet.val);
    if (topic.includes('magnetometer')) pushSample(emChart, 0, packet.val);
    if (topic.includes('vlf')) pushSample(emChart, 1, packet.val);

    if (topic.includes('gnss')) document.getElementById('val-gnss').textContent = `${packet.val.toFixed(2)} mm`;
    if (topic.includes('tilt')) document.getElementById('val-tilt').textContent = `${packet.val.toFixed(3)} µrad`;
    if (topic.includes('radon')) document.getElementById('val-radon').textContent = `${packet.val.toFixed(1)} Bq/m³`;
    if (topic.includes('water')) document.getElementById('val-water').textContent = `${packet.val.toFixed(2)} kPa`;

    seismicChart.update();
    emChart.update();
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

// Multi-Sensor Simulation Mode (Tests how all sensors respond to an event)
let simTick = 0;
let quakeInjected = 0;

document.getElementById('sim-btn').addEventListener('click', () => {
  quakeInjected = 45; // Trigger simulated multi-sensor earthquake sequence
});

setInterval(() => {
  if (document.getElementById('mqtt-status').textContent === 'CONNECTED') return;

  simTick++;
  const noise = () => (Math.random() - 0.5) * 0.25;
  let geo = noise(), accel = noise() * 0.5, infra = noise() * 0.4;
  let mag = noise() * 0.6, vlf = noise() * 0.5;

  const alertBadge = document.getElementById('fusion-alert');

  if (quakeInjected > 0) {
    quakeInjected--;
    // Phase 1: EM & VLF perturbation + P-wave arrival
    if (quakeInjected > 30) {
      mag += Math.sin(simTick * 0.8) * 2.2;
      vlf += Math.cos(simTick * 0.6) * 1.8;
      geo += Math.sin(simTick * 1.8) * 1.6;
      alertBadge.textContent = 'P-WAVE + EM CORRELATION';
      alertBadge.className = 'badge warn';
    }
    // Phase 2: Strong S-wave shaking + Infrasound air wave
    else if (quakeInjected > 12) {
      geo += Math.sin(simTick * 1.5) * 4.2;
      accel += Math.sin(simTick * 1.5) * 3.8;
      infra += Math.cos(simTick * 0.9) * 3.1;
      document.getElementById('val-gnss').textContent = '4.85 mm (SHIFT)';
      document.getElementById('val-tilt').textContent = '1.420 µrad';
      document.getElementById('val-radon').textContent = '114.5 Bq/m³';
      alertBadge.textContent = 'CONFIRMED SEISMIC EVENT';
      alertBadge.className = 'badge warn';
    } else {
      alertBadge.textContent = 'DECAY / POST-EVENT';
    }
  } else {
    alertBadge.textContent = 'NOMINAL (NO ANOMALY)';
    alertBadge.className = 'badge ok';
  }

  pushSample(seismicChart, 0, geo);
  pushSample(seismicChart, 1, accel);
  pushSample(seismicChart, 2, infra);
  pushSample(emChart, 0, mag);
  pushSample(emChart, 1, vlf);

  seismicChart.update();
  emChart.update();
}, 150);

// Load Live USGS & NOAA Feeds
async function refreshFeeds() {
  const quakes = await fetchUSGSData();
  map.updateQuakes(quakes);

  document.getElementById('quake-list').innerHTML = quakes.slice(0, 20).map(eq => `
    <li>
      <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}
      <div style="color:#94a3b8; font-size:0.8rem;">${Math.round(eq.distanceKm)} km away | P-wave: ${eq.pWaveEtaSec}s</div>
    </li>
  `).join('');

  const kpData = await fetchNOAAKpIndex();
  const latest = kpData.at(-1);
  if (latest && !isNaN(latest.kp)) {
    const badge = document.getElementById('kp-val');
    badge.textContent = `Kp ${latest.kp.toFixed(1)}`;
    badge.className = latest.kp >= CONFIG.thresholds.kpStormWarning ? 'badge warn' : 'badge ok';
  }
}

refreshFeeds();
setInterval(refreshFeeds, 60000);
