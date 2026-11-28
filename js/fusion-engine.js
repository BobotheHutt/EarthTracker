export class BrowserFusionEngine {
  constructor() {
    this.buffers = {
      localAccel: [],
      remoteSeismic: [],
      geomagnetic: [],
      ionospheric: []
    };
    this.maxSamples = 120;
  }

  pushSample(channel, value) {
    if (!this.buffers[channel]) return;
    this.buffers[channel].push(value);
    if (this.buffers[channel].length > this.maxSamples) {
      this.buffers[channel].shift();
    }
  }

  computeStaLta(samples, staLen = 15) {
    if (samples.length < 40) return 0;
    const absVals = samples.map(v => Math.abs(v));
    const lta = absVals.reduce((a, b) => a + b, 0) / absVals.length;
    const staSlice = absVals.slice(-staLen);
    const sta = staSlice.reduce((a, b) => a + b, 0) / staSlice.length;
    return sta / (lta + 1e-6);
  }

  evaluate(nearbyQuakesCount, kpIndex) {
    const accelRatio = this.computeStaLta(this.buffers.localAccel);
    const magRatio = this.computeStaLta(this.buffers.geomagnetic);

    let score = 0;
    const signals = [];

    // 1. Local Device MEMS Accelerometer Spike
    if (accelRatio > 3.2) {
      score += 40;
      signals.push(`Local MEMS Trigger (STA/LTA ${accelRatio.toFixed(1)})`);
    }

    // 2. Regional Seismic Network Confirmation (USGS)
    if (nearbyQuakesCount > 0) {
      score += 35;
      signals.push(`${nearbyQuakesCount} Regional Quake(s) Active`);
    }

    // 3. Geomagnetic / Ionospheric Cross-Check (NOAA)
    if (magRatio > 2.5 && kpIndex < 5.0) {
      score += 25;
      signals.push('Non-Solar EM Perturbation');
    } else if (kpIndex >= 5.0) {
      signals.push('Solar Storm Active (EM Filtered Out)');
    }

    let status = 'NOMINAL (QUIET)';
    let level = 'ok';

    if (score >= 65) {
      status = 'CONFIRMED MULTI-SENSOR EVENT';
      level = 'danger';
    } else if (score >= 35) {
      status = 'ELEVATED ACTIVITY / WATCH';
      level = 'warn';
    }

    return { status, level, score, signals, accelRatio };
  }
}
