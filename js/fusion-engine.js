export class BrowserFusionEngine {
  constructor() {
    this.buffers = {
      localAccel: new Array(),
      geomagnetic: new Array()
    };
    this.enabled = {
      mems: true,
      regional: true,
      mag: true,
      iono: true,
      kp: true
    };
    this.maxSamples = 120;
  }

  setSensorEnabled(key, isEnabled) {
    this.enabled[key] = isEnabled;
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

  evaluate({ nearbyQuakesCount, kpIndex, xrayFlux }) {
    const accelRatio = this.computeStaLta(this.buffers.localAccel);
    const magRatio = this.computeStaLta(this.buffers.geomagnetic);

    let score = 0;
    const signals = new Array();

    if (this.enabled.mems && accelRatio > 3.2) {
      score += 40;
      signals.push(`MEMS Trigger (STA/LTA ${accelRatio.toFixed(1)})`);
    }

    if (this.enabled.regional && nearbyQuakesCount > 0) {
      score += 35;
      signals.push(`${nearbyQuakesCount} Regional Quake(s) Active`);
    }

    const solarFlareActive = this.enabled.iono && xrayFlux >= 1e-5;
    const stormActive = this.enabled.kp && kpIndex >= 5.0;

    if (this.enabled.mag && magRatio > 2.5 && !stormActive && !solarFlareActive) {
      score += 25;
      signals.push('Non-Solar Geomagnetic Anomaly');
    } else if (stormActive || solarFlareActive) {
      signals.push('Solar/Ionospheric Noise Filtered');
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

    return { status, level, score, signals };
  }
}
