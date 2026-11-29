// Workers don't use the page's import map, so carry the version through by hand.
const ready = import(`./regions.js${new URL(import.meta.url).search}`).then(m => {
  ({ TECTONIC_REGIONS, distanceKm, classifyRegion } = m);
});
let TECTONIC_REGIONS, distanceKm, classifyRegion;

// Classic STA/LTA on a per-second amplitude envelope (latest ~10 min window from the main thread).
// The window is re-fetched each cycle, so nothing accumulates between messages.
// Named tectonic zone, or a ~15 degree grid cell for open ocean so unrelated oceanic events never combine.
function zoneOf(lat, lon) {
  const reg = classifyRegion(lat, lon);
  if (reg.id !== 'global') return reg;
  return { id: `global:${Math.round(lat / 15)}:${Math.round(lon / 15)}`, name: 'Open Ocean / Other' };
}

function computeStaLta(envelope, staLen = 10) {
  if (!envelope || envelope.length < staLen * 4) return 0;
  const lta = envelope.reduce((a, v) => a + v, 0) / envelope.length;
  const sta = envelope.slice(-staLen).reduce((a, v) => a + v, 0) / staLen;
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

self.onmessage = async (e) => {
  await ready;
  const { quakes, irisEnvelope, irisStation, magStations, magDetectionEnabled, kpIndex, xrayFlux, solarWindSpeed, thresholds } = e.data;

  const staLtaRatio = computeStaLta(irisEnvelope);
  const swarms = clusterSwarms(quakes, thresholds);
  const solarActive = kpIndex >= thresholds.kpStormWarning || xrayFlux >= 1e-5 || solarWindSpeed >= thresholds.solarWindStorm;

  // Regional Coincidence Scoring: only sensors in the same zone combine, and each sensor
  // CLASS counts once per zone (so ten aftershocks or two M5.5s can't fake a "coincidence").
  //   waveform = GSN STA/LTA trigger, catalog = swarms + major quakes, mag = magnetometer spike
  const zoneScores = new Map();
  const addZoneScore = (zone, cls, pts, label) => {
    const cur = zoneScores.get(zone.id) || { name: zone.name, byClass: new Map(), labels: new Array() };
    cur.byClass.set(cls, Math.max(cur.byClass.get(cls) || 0, pts));
    cur.labels.push(label);
    zoneScores.set(zone.id, cur);
  };

  if (staLtaRatio >= thresholds.staLtaTrigger && irisStation?.lat != null) {
    addZoneScore(zoneOf(irisStation.lat, irisStation.lon), 'waveform', 45, `GSN Waveform Trigger ${irisStation.name} (${staLtaRatio.toFixed(1)})`);
  }

  swarms.forEach(sw => addZoneScore(zoneOf(sw.lat, sw.lon), 'catalog', 35, `Swarm: ${sw.region} (${sw.count} quakes)`));

  quakes.filter(q => q.mag >= 5.5 && q.ageSec < 7200).forEach(eq => {
    addZoneScore(zoneOf(eq.lat, eq.lon), 'catalog', 40, `M${eq.mag.toFixed(1)} Major Quake`);
  });

  if (magDetectionEnabled && !solarActive && magStations && magStations.length >= 2) {
    const sorted = magStations.map(s => Math.abs(s.currentDelta)).sort((a, b) => a - b);
    const median = sorted.at(Math.floor(sorted.length / 2));
    magStations.forEach(st => {
      const diff = Math.abs(st.currentDelta) - median;
      if (diff >= 12) addZoneScore(zoneOf(st.lat, st.lon), 'mag', 35, `Mag Spike ${st.code} (+${diff.toFixed(1)} nT)`);
    });
  }

  let peakScore = 0;
  let peakClasses = 0;
  let peakZoneName = '';
  const allDetections = new Array();

  zoneScores.forEach((val) => {
    val.labels.forEach(l => allDetections.push(l));
    const score = Array.from(val.byClass.values()).reduce((a, v) => a + v, 0);
    if (score > peakScore) {
      peakScore = score;
      peakClasses = val.byClass.size;
      peakZoneName = val.name;
    }
  });

  if (solarActive) allDetections.push('Solar Storm/Flare (EM Filtered)');

  let status = 'NOMINAL — WORKER STREAMING';
  let level = 'ok';
  if (peakScore >= 65 && peakClasses >= 2) {
    status = `REGIONAL COINCIDENCE: ${peakZoneName.toUpperCase()}`;
    level = 'warn';
  } else if (peakScore >= 35) {
    status = 'ELEVATED REGIONAL ACTIVITY';
    level = 'warn';
  }

  self.postMessage({ status, level, score: peakScore, detections: allDetections, swarms, staLtaRatio });
};
