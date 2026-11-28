import { CONFIG } from './config.js';
import {
  fetchUSGSData,
  fetchNOAAKpIndex,
  fetchNOAAXrayFlux,
  fetchUSGSMagnetometer,
  fetchTectonicBoundaries
} from './feeds.js';
import { SeismicMap } from './map.js';
import { ObservatoryCharts } from './charts.js';
import { initControls } from './controls.js';
import { BrowserFusionEngine } from './fusion-engine.js';
import { initInfoPopout } from './info-guide.js';

const map = new SeismicMap('map');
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
    fetchUSGSMagnetometer()
  ));

  const quakes = results.at(0);
  const kpData = results.at(1);
  const xrayFlux = results.at(2);
  const magSeries = results.at(3);

  map.updateQuakes(quakes);
  charts.updateSeismic(quakes);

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
    charts.updateEM(normalized, ionoIndex);
  }

  const evalResult = fusion.evaluate({
    strongQuakesCount: quakes.filter(q => q.mag >= 5.0).length,
    nearbyQuakesCount: quakes.filter(q => q.distanceKm < 500).length,
    kpIndex: latestKp,
    xrayFlux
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
