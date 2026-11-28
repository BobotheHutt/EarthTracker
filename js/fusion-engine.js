export class BrowserFusionEngine {
  constructor() {
    this.buffers = {
      geomagnetic: new Array()
    };
    this.enabled = {
      seismicRate: true,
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

  computeStaLta(samples, staLen = 10) {
    if (samples.length < 25) return 0;
    const absVals = samples.map(v => Math.abs(v));
    const lta = absVals.reduce((a, b) => a + b, 0) / absVals.length;
    const staSlice = absVals.slice(-staLen);
    const sta = staSlice.reduce((a, b) => a + b, 0) / staSlice.length;
    return sta / (lta + 1e-6);
  }

  evaluate({ strongQuakesCount, nearbyQuakesCount, kpIndex, xrayFlux }) {
    const magRatio = this.computeStaLta(this.buffers.geomagnetic);
    let score = 0;
    const signals = new Array();

    if (this.enabled.seismicRate && nearbyQuakesCount > 0) {
      score += 40;
      signals.push(`${nearbyQuakesCount} Regional Quake(s) < 500km`);
    }

    if (this.enabled.seismicRate && strongQuakesCount > 0) {
      score += 30;
      signals.push(`${strongQuakesCount} Global M5.0+ Event(s)`);
    }

    const solarFlareActive = this.enabled.iono && xrayFlux >= 1e-5;
    const stormActive = this.enabled.kp && kpIndex >= 5.0;

    if (this.enabled.mag && magRatio > 2.2 && !stormActive && !solarFlareActive) {
      score += 30;
      signals.push('Non-Solar Geomagnetic Perturbation');
    } else if (stormActive || solarFlareActive) {
      signals.push('Solar Storm / Flare Active (EM Filtered)');
    }

    let status = 'NOMINAL (QUIET)';
    let level = 'ok';

    if (score >= 65) {
      status = 'HIGH MULTI-DOMAIN ACTIVITY';
      level = 'warn';
    } else if (score >= 30) {
      status = 'ELEVATED GEOPHYSICAL WATCH';
      level = 'warn';
    }

    return { status, level, score, signals };
  }
}
