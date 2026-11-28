import { CONFIG } from './config.js';
import { calculateDistance } from './feeds/seismic-feeds.js';

export class BrowserFusionEngine {
  computeStaLta(samples, staLen = 15) {
    if (!samples || samples.length < 40) return 0;
    const absVals = samples.map(v => Math.abs(v));
    const lta = absVals.reduce((a, b) => a + b, 0) / absVals.length;
    const staSlice = absVals.slice(-staLen);
    const sta = staSlice.reduce((a, b) => a + b, 0) / staSlice.length;
    return sta / (lta + 1e-6);
  }

  detectMicroSwarms(quakes) {
    const recent = quakes.filter(q => q.ageSec <= CONFIG.thresholds.swarmWindowSec);
    const swarms = new Array();
    const visited = new Set();

    recent.forEach(seed => {
      if (visited.has(seed.id)) return;
      const cluster = recent.filter(other =>
        calculateDistance(seed.lat, seed.lon, other.lat, other.lon) <= CONFIG.thresholds.swarmRadiusKm
      );
      if (cluster.length >= CONFIG.thresholds.swarmMinEvents) {
        cluster.forEach(c => visited.add(c.id));
        const avgLat = cluster.reduce((s, c) => s + c.lat, 0) / cluster.length;
        const avgLon = cluster.reduce((s, c) => s + c.lon, 0) / cluster.length;
        const maxMag = Math.max(...cluster.map(c => c.mag));
        const latestTime = Math.max(...cluster.map(c => c.time));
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
          events: cluster
        });
      }
    });

    return swarms.sort((a, b) => b.count - a.count);
  }

  evaluateMagneticDifferential(magStations, kpIndex, solarWindSpeed) {
    const deltas = magStations.map(s => Math.abs(s.currentDelta));
    if (deltas.length < 2) return { anomalyStation: null, differentialNt: 0 };

    const sorted = Array.from(deltas).sort((a, b) => a - b);
    const median = sorted.at(Math.floor(sorted.length / 2));

    let outlier = null;
    let maxDiff = 0;

    magStations.forEach(st => {
      const diff = Math.abs(st.currentDelta) - median;
      if (diff > maxDiff) {
        maxDiff = diff;
        outlier = st;
      }
    });

    const spaceWeatherCalm = kpIndex < CONFIG.thresholds.kpStormWarning && solarWindSpeed < CONFIG.thresholds.solarWindStorm;
    if (spaceWeatherCalm && maxDiff >= 12) {
      return { anomalyStation: outlier, differentialNt: maxDiff };
    }
    return { anomalyStation: null, differentialNt: maxDiff };
  }

  evaluateAll({ quakes, irisWave, magStations, kpIndex, xrayFlux, solarWindSpeed }) {
    const swarms = this.detectMicroSwarms(quakes);
    const staLtaRatio = this.computeStaLta(irisWave);
    const magDiff = this.evaluateMagneticDifferential(magStations, kpIndex, solarWindSpeed);
    const majorGlobal = quakes.filter(q => q.mag >= 5.5 && q.ageSec < 7200);

    let score = 0;
    const detections = new Array();

    if (staLtaRatio >= CONFIG.thresholds.staLtaTrigger) {
      score += 45;
      detections.push(`GSN Waveform Trigger (STA/LTA ${staLtaRatio.toFixed(1)})`);
    }

    if (swarms.length > 0) {
      score += 35;
      detections.push(`${swarms.length} Active Fault Swarm(s)`);
    }

    if (magDiff.anomalyStation) {
      score += 30;
      detections.push(`Mag Differential at ${magDiff.anomalyStation.code} (+${magDiff.differentialNt.toFixed(1)} nT)`);
    }

    if (majorGlobal.length > 0) {
      score += 35;
      detections.push(`${majorGlobal.length} Major M5.5+ Event(s) < 2h`);
    }

    const solarActive = kpIndex >= CONFIG.thresholds.kpStormWarning || xrayFlux >= 1e-5 || solarWindSpeed >= CONFIG.thresholds.solarWindStorm;
    if (solarActive) {
      detections.push('Solar Wind/Flare Active (EM Filtered)');
    }

    let status = 'NOMINAL — SCANNING GLOBAL STREAMS';
    let level = 'ok';

    if (score >= 65) {
      status = 'MULTI-SENSOR ANOMALY DETECTED';
      level = 'warn';
    } else if (score >= 30) {
      status = 'ELEVATED DETECTOR ACTIVITY';
      level = 'warn';
    }

    return { status, level, score, detections, swarms, staLtaRatio };
  }
}
