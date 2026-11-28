import { CONFIG } from './config.js';
import { fetchUSGSData, fetchNOAAKpIndex } from './feeds.js';
import { SeismicMap } from './map.js';

const map = new SeismicMap('map');

// UTC Clock
setInterval(() => {
  document.getElementById('clock').textContent = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}, 1000);

// Magnitude Distribution Chart
const magChart = new Chart(document.getElementById('magChart'), {
  type: 'bar',
  data: {
    labels: ['M2.5–2.9', 'M3.0–3.9', 'M4.0–4.9', 'M5.0–5.9', 'M6.0+'],
    datasets: [{
      label: 'Quake Count (24h)',
      data:,
      backgroundColor: ['#38bdf8', '#38bdf8', '#f59e0b', '#ef4444', '#dc2626'],
      borderRadius: 4
    }]
  },
  options: {
    plugins: { legend: { display: false } },
    scales: {
      y: { beginAtZero: true, ticks: { color: '#94a3b8', precision: 0 } },
      x: { ticks: { color: '#94a3b8' } }
    }
  }
});

// Load Seismic Map, Stats & Feed
async function refreshSeismic() {
  const quakes = await fetchUSGSData();
  map.updateQuakes(quakes);

  // Update summary stats
  document.getElementById('total-quakes').textContent = quakes.length;
  const maxEq = quakes.reduce((max, eq) => (eq.mag > max.mag ? eq : max), quakes.at(0));
  if (maxEq) {
    document.getElementById('max-quake').textContent = `M${maxEq.mag.toFixed(1)} (${maxEq.place.split(' of ').pop()})`;
  }

  // Update magnitude buckets
  const buckets =;
  quakes.forEach(eq => {
    if (eq.mag < 3.0) buckets[0]++;
    else if (eq.mag < 4.0) buckets[1]++;
    else if (eq.mag < 5.0) buckets[2]++;
    else if (eq.mag < 6.0) buckets[3]++;
    else buckets[4]++;
  });
  magChart.data.datasets[0].data = buckets;
  magChart.update();

  // Update list
  const list = document.getElementById('quake-list');
  list.innerHTML = quakes.slice(0, 25).map(eq => `
    <li>
      <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}
      <div style="color:#94a3b8; font-size:0.8rem;">${Math.round(eq.distanceKm)} km away | Depth: ${eq.depth.toFixed(1)} km</div>
    </li>
  `).join('');
}

// Load NOAA Kp-Index
async function refreshSpaceWeather() {
  const kpData = await fetchNOAAKpIndex();
  const latest = kpData.at(-1);
  if (!latest || isNaN(latest.kp)) return;

  const badge = document.getElementById('kp-val');
  badge.textContent = `Kp ${latest.kp.toFixed(1)}`;
  const isStorm = latest.kp >= CONFIG.thresholds.kpStormWarning;
  badge.className = isStorm ? 'badge warn' : 'badge ok';
  document.getElementById('geo-status').textContent = isStorm ? 'Geomagnetic Storm' : 'Quiet';
}

refreshSeismic();
refreshSpaceWeather();
setInterval(refreshSeismic, 60000);
setInterval(refreshSpaceWeather, 300000);
