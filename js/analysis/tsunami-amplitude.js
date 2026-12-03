// A rough guess at how big a tsunami's rise-and-fall (crest to trough, in centimetres) will be at coastal tide gauges, from the quake's
// magnitude and how far away the gauge is. Fitted to the biggest wave seen by each of about 2,500 gauge records after ten real tsunamis
// (Tohoku 2011, Kamchatka 2025, Alaska 2018 and 2021, Illapel, Chiapas, Kaikoura, Kermadec, South Sandwich, Noto; M7.5 to 9.1):
//   typical size = 11 cm x 3.3 per magnitude step above M8 x (distance / 2,000 km) to the power -0.4
// Individual gauges scatter by a factor of about 4 either way (bays, shelves and harbours amplify, open coasts don't), and quakes
// below M7.5 are extrapolated, so we only ever show a wide range. Not a forecast and not a warning.
const AT = { near: 500, mid: 2000, far: 8000 };   // representative distances in km (under 1,000, 1,000 to 4,000, over 4,000)
const A = 11, PER_MAG = 3.25, DIST_POWER = -0.4;
const LOW = 3.9, HIGH = 4.5;                      // 10th and 90th percentile of the scatter around the typical size

// The same guess for one specific distance in km.
export function waveAt(mag, km) {
  const mid = Math.max(3, A * Math.pow(PER_MAG, mag - 8) * Math.pow(Math.max(50, km) / 2000, DIST_POWER));
  return { lo: Math.max(2, mid / LOW), mid, hi: mid * HIGH };
}

export function waveBands(mag) {
  const out = {};
  for (const k of Object.keys(AT)) {
    const mid = Math.max(3, A * Math.pow(PER_MAG, mag - 8) * Math.pow(AT[k] / 2000, DIST_POWER));
    out[k] = { lo: Math.max(2, mid / LOW), mid, hi: mid * HIGH };
  }
  return out;
}
