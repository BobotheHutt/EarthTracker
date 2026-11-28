import { TECTONIC_REGIONS, distanceKm, classifyRegion } from './regions.js';

// Fixed-size ring buffer (zero memory growth over days)
const RING_SIZE = 240;
const waveRing = new Float32Array(RING_SIZE);
let waveCount = 0;

function pushWaveSamples(samples) {
  for (let i = 0; i < samples.length; i++) {
    waveRing[waveCount % RING_SIZE] = samples[i];
    waveCount++;
  }
}

function computeRingStaLta(staLen = 15) {
  const valid = Math.min(waveCount, RING_SIZE);
  if (valid < 40) return 0;

  let totalSum = 0;
  let staSum = 0;
  for (let i = 0; i < valid; i++) {
    const idx = (waveCount - 1 - i) % RING_SIZE;
    const absVal = Math.abs(waveRing[idx]);
    totalSum += absVal;
    if (i < staLen) staSum += absVal;
  }
  const lta = totalSum / valid;
  const sta = staSum / staLen;
  return sta / (lta + 1e-6);
}

function clusterSwarms(quakes, cfg) {
  const recent = quakes.filter(q => q.ageSec <= cfg.swarmWindowSec);
  const swarms = new Array();
  const visited = new Set();

  recent.forEach(seed => {
    if (visited.has(seed.id)) return;
    const cluster = recent.filter(other => distanceKm(seed.lat, seed.lon, other.lat, other.lon) <= cfg.swarmRadiusKm);
    if (cluster.length >= cfg.swarmMinEvents) {
      cluster.forEach(c => visited.add(c.id));
      const avgLat = cluster.reduce((s, c) => s + c.lat, 0) / cluster.length;
      const avgLon = cluster.reduce((s, c) => s + c.lon, 0) / cluster.length;
      const maxMag = Math.max(...cluster.map(c => c.mag));
      const latestTime = Math.max(...cluster.map(c => c.time));
      const regionObj = classifyRegion(avgLat, avgLon);
      const cleanRegion = seed.place.includes(' of ') ? seed.place.split(' of ').pop() : seed.place;

      swarms.push({
        id: `swarm-${seed.id}`,
        lat: avgLat,
        lon: avgLon,
        count: cluster.length,
        maxMag,
        latestTime,
        place: seed.place,
        region: cleanRegion,
        zoneId: regionObj.id,
        events: cluster
      });
    }
  });

  return swarms.sort((a, b) => b.count - a.count);
}

self.onmessage = (e) => {
  const { quakes, irisWave, magStations, kpIndex, xrayFlux, solarWindSpeed, thresholds } = e.data;
  if (irisWave && irisWave.length > 0) pushWaveSamples(irisWave);

  const staLtaRatio = computeRingStaLta();
  const swarms = clusterSwarms(quakes, thresholds);
  const solarActive = kpIndex >= thresholds.kpStormWarning || xrayFlux >= 1e-5 || solarWindSpeed >= thresholds.solarWindStorm;

  // Regional Coincidence Scoring (only combine sensors in the same tectonic zone)
  const zoneScores = new Map();
  const addZoneScore = (zoneId, pts, label) => {
    const cur = zoneScores.get(zoneId) || { score: 0, labels: new Array() };
    cur.score += pts;
    cur.labels.push(label);
    zoneScores.set(zoneId, cur);
  };

  if (staLtaRatio >= thresholds.staLtaTrigger) {
    addZoneScore('pnw', 45, `GSN Waveform Trigger (${staLtaRatio.toFixed(1)})`);
  }

  swarms.forEach(sw => addZoneScore(sw.zoneId, 35, `Swarm: ${sw.region} (${sw.count} quakes)`));

  quakes.filter(q => q.mag >= 5.5 && q.ageSec < 7200).forEach(eq => {
    const zone = classifyRegion(eq.lat, eq.lon);
    addZoneScore(zone.id, 40, `M${eq.mag.toFixed(1)} Major Quake`);
  });

  if (!solarActive && magStations.length >= 2) {
    const sorted = magStations.map(s => Math.abs(s.currentDelta)).sort((a, b) => a - b);
    const median = sorted.at(Math.floor(sorted.length / 2));
    magStations.forEach(st => {
      const diff = Math.abs(st.currentDelta) - median;
      if (diff >= 12) {
        const zone = classifyRegion(st.lat, st.lon);
        addZoneScore(zone.id, 35, `Mag Spike ${st.code} (+${diff.toFixed(1)} nT)`);
      }
    });
  }

  let peakScore = 0;
  let peakZoneName = '';
  const allDetections = new Array();

  zoneScores.forEach((val, zId) => {
    val.labels.forEach(l => allDetections.push(l));
    if (val.score > peakScore) {
      peakScore = val.score;
      const found = TECTONIC_REGIONS.find(r => r.id === zId);
      peakZoneName = found ? found.name : 'Global Zone';
    }
  });

  if (solarActive) allDetections.push('Solar Storm/Flare (EM Filtered)');

  let status = 'NOMINAL — WORKER STREAMING';
  let level = 'ok';
  if (peakScore >= 65) {
    status = `REGIONAL COINCIDENCE: ${peakZoneName.toUpperCase()}`;
    level = 'warn';
  } else if (peakScore >= 35) {
    status = 'ELEVATED REGIONAL ACTIVITY';
    level = 'warn';
  }

  self.postMessage({ status, level, score: peakScore, detections: allDetections, swarms, staLtaRatio });
};
