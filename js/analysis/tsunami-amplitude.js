// A rough guess at how big a tsunami's rise-and-fall (crest to trough, in centimetres) will typically be at coastal gauges,
// from the quake's magnitude and how far the gauge is. Fitted loosely to gauge records of past tsunamis; real heights
// vary by a factor of several from coast to coast (bays, shelves and harbours amplify), so we only ever show a wide range.
// Not a forecast and not a warning.
const BASE = { near: 150, mid: 50, far: 30 };   // typical crest-to-trough at M8, centimetres
const PER_MAG = 3.2;                            // each magnitude step is roughly this many times bigger
const SPREAD = 4;                               // "usually within" a factor of about 4 either way

export function waveBands(mag) {
  const out = {};
  for (const k of Object.keys(BASE)) {
    const mid = BASE[k] * Math.pow(PER_MAG, mag - 8);
    out[k] = { lo: mid / SPREAD, mid, hi: mid * SPREAD };
  }
  return out;
}
