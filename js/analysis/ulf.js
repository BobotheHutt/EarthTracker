// Geomagnetic ULF power, for the Research view "ULF signals" (js/map/ulf-layer.js). A claim made since the 1990s
// (Hayakawa and others; Guam before the 1993 M8.0, Loma Prieta 1989): weeks before a big quake, the ground's
// magnetic field wobbles more at ultra-low frequencies (about 0.01 Hz, periods of a minute or two), and more in the
// vertical (Z) than the horizontal (H), so the ratio Z/H goes up. The method used in those studies: each night (local
// midnight to 4 am, when the Sun's effects are smallest) measure the power of Z and H in that band from 1-second data,
// leave out nights with geomagnetic storms, and call a night anomalous when log Z/H stands more than 2 standard
// deviations above the past 30 quiet nights. Then check whether quakes came in the following weeks.
//
// The data: USGS geomagnetic observatories, 1-second H and Z (geomag.usgs.gov, since about 2013, with gaps).

export const ULF = {
  BAND: [0.005, 0.015],   // Hz: around 0.01 Hz, as in the studies
  NIGHT_LT: [0, 4],       // local solar time, hours
  SEG: 2048,              // samples per FFT segment (34 minutes), half-overlapping, Hann window
  MAX_GAP: 0.02,          // a segment with more than 2% missing seconds is left out
  KP_MAX: 4,              // nights with Kp 4 or more (unsettled to storm) are left out
  BASE_N: 30, MIN_BASE: 15, SIGMA: 2,
  R_KM: 150, MIN_MAG: 5, MAX_DEPTH: 70, AFTER_D: 30,
  STATIONS: [
    { code: 'SHU', name: 'Shumagin, AK', lat: 55.348, lon: -160.465 },
    { code: 'GUA', name: 'Dededo, Guam', lat: 13.588, lon: 144.867 },
    { code: 'SJG', name: 'San Juan, PR', lat: 18.111, lon: -66.150 }
  ]
};
const DAY = 86400e3, H = 3600e3;

// the UTC start and end of the night window (local solar time) of local date `day` (ms at 00:00 UTC of that date)
export function nightWindow(lon, day, o = ULF) {
  const off = lon / 15 * H;   // local solar time = UTC + lon/15 hours
  return [day + o.NIGHT_LT[0] * H - off, day + o.NIGHT_LT[1] * H - off];
}

// in-place radix-2 FFT (re, im of length 2^k)
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
const HANN = new Map();
const hann = (n) => { if (!HANN.has(n)) HANN.set(n, Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)))); return HANN.get(n); };

// Mean power in the band of a 1-second series (nulls allowed), Welch's method: half-overlapping Hann segments, each with
// its straight-line trend removed and short gaps filled in. Returns {power, segs} or null when no segment is usable.
export function bandPower(x, o = ULF) {
  const n = o.SEG, w = hann(n), lo = Math.ceil(o.BAND[0] * n), hi = Math.floor(o.BAND[1] * n);
  let sum = 0, segs = 0;
  for (let s = 0; s + n <= x.length; s += n / 2) {
    const seg = new Float64Array(n);
    let missing = 0, last = null;
    for (let i = 0; i < n; i++) { const v = x[s + i]; if (v == null || !Number.isFinite(v)) { missing++; seg[i] = NaN; } else { seg[i] = v; last = v; } }
    if (missing > o.MAX_GAP * n || last === null) continue;
    // fill gaps by carrying the last value forward (the first ones backward)
    let first = 0; while (Number.isNaN(seg[first])) first++;
    for (let i = 0; i < first; i++) seg[i] = seg[first];
    for (let i = first; i < n; i++) if (Number.isNaN(seg[i])) seg[i] = seg[i - 1];
    // remove the straight-line trend
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += i; sy += seg[i]; sxx += i * i; sxy += i * seg[i]; }
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx), a = (sy - b * sx) / n;
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = (seg[i] - a - b * i) * w[i];
    fft(re, im);
    let p = 0;
    for (let k = lo; k <= hi; k++) p += re[k] * re[k] + im[k] * im[k];
    sum += p / (hi - lo + 1); segs++;
  }
  return segs ? { power: sum / segs, segs } : null;
}

// one night's numbers from its H and Z series: {h, z, zh} (powers in nT^2 per bin, arbitrary scale) or null
export function nightValue(hSeries, zSeries, o = ULF) {
  const h = bandPower(hSeries, o), z = bandPower(zSeries, o);
  if (!h || !z || h.segs < 3 || z.segs < 3 || !(h.power > 0)) return null;
  return { h: h.power, z: z.power, zh: z.power / h.power };
}

// Anomalous nights: nights [{day, zh, kp}] (any order). A night counts when it is quiet (kp below KP_MAX); its score is
// how many standard deviations log10 Z/H stands above the previous BASE_N quiet nights (at least MIN_BASE of them in
// the past 60 days). Returns the nights sorted with {score, anomaly} added (score null when it can't be scored).
export function scoreNights(nights, o = ULF) {
  const l = nights.slice().sort((a, b) => a.day - b.day), base = [];
  for (const n of l) {
    const quiet = n.zh > 0 && !(n.kp >= o.KP_MAX);
    while (base.length && base[0].day < n.day - 60 * DAY) base.shift();
    let score = null;
    if (quiet && base.length >= o.MIN_BASE) {
      const v = base.map(b => b.v), m = v.reduce((a, b) => a + b, 0) / v.length;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
      score = sd > 0 ? (Math.log10(n.zh) - m) / sd : null;
    }
    n.score = score; n.anomaly = score !== null && score > o.SIGMA;
    if (quiet) { base.push({ day: n.day, v: Math.log10(n.zh) }); if (base.length > o.BASE_N) base.shift(); }
  }
  return l;
}

const km = (lat1, lon1, lat2, lon2) => {
  const r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
};
// the quakes that count for a station: M MIN_MAG+, at most MAX_DEPTH deep, within R_KM. quakes: [{time, lat, lon, depth, mag}]
export const nearQuakes = (st, quakes, o = ULF) => quakes.filter(q => q.mag >= o.MIN_MAG && !(q.depth > o.MAX_DEPTH) && km(st.lat, st.lon, q.lat, q.lon) <= o.R_KM).sort((a, b) => a.time - b.time);

// The test, for one station's scored nights and its quakes: how often a quake followed within AFTER_D days of an
// anomalous night, against all scored nights; and of the quakes with scored nights before them, how many had an
// anomalous night in the AFTER_D days before, against the share of nights that were anomalous. `now`: nights whose
// AFTER_D days haven't passed are left out.
export function testStation(nights, quakes, now, o = ULF, shifts = 0) {
  const DAYS = o.AFTER_D, scored = nights.filter(n => n.score !== null && n.day + (DAYS + 1) * DAY <= now);
  const qd = new Set(quakes.map(q => Math.floor(q.time / DAY) * DAY));
  const after = (d) => { for (let k = 1; k <= DAYS; k++) if (qd.has(d + k * DAY)) return true; return false; };
  const before = (d) => { for (let k = 0; k < DAYS; k++) if (qd.has(d - k * DAY)) return true; return false; };
  const an = scored.filter(n => n.anomaly);
  const days = new Set(scored.map(n => n.day)), anDays = new Set(an.map(n => n.day));
  // of the quakes with data on at least half the nights before them: how many had an anomalous night in the DAYS before
  // ("warned"), and the share of all scored nights that had one in the DAYS before them (what chance gives)
  const warnedAt = (d0) => { let seen = 0, hit = false; for (let k = 1; k <= DAYS; k++) { const d = d0 - k * DAY; if (days.has(d)) { seen++; if (anDays.has(d)) hit = true; } } return seen >= DAYS / 2 ? hit : null; };
  let qn = 0, qHit = 0, cn = 0, cHit = 0;
  for (const q of quakes) { const w = warnedAt(Math.floor(q.time / DAY) * DAY); if (w !== null) { qn++; if (w) qHit++; } }
  for (const n of scored) { const w = warnedAt(n.day); if (w !== null) { cn++; if (w) cHit++; } }
  // shift test: the anomaly flags moved along the scored nights by a random offset (keeping their clustering); p is how
  // often the shifted flags are followed by quakes at least as often as the real ones
  const flags = scored.map(n => n.anomaly), aft = scored.map(n => after(n.day));
  const rateAt = (sh) => { let h = 0, c = 0; for (let i = 0; i < flags.length; i++) if (flags[(i + sh) % flags.length]) { c++; if (aft[i]) h++; } return c ? h / c : 0; };
  let p = null;
  if (shifts && flags.length > 200) {
    const real = rateAt(0); let ge = 0, seed = 7;
    for (let k = 0; k < shifts; k++) { seed = (seed * 1103515245 + 12345) % 2 ** 31; if (rateAt(60 + Math.floor(seed / 2 ** 31 * (flags.length - 120))) >= real) ge++; }
    p = ge / shifts;
  }
  return {
    nights: scored.length, anomalies: an.length,
    followed: an.filter(n => after(n.day)).length, base: scored.filter(n => after(n.day)).length,
    preceded: an.filter(n => before(n.day)).length, baseBefore: scored.filter(n => before(n.day)).length,
    quakes: qn, warned: qHit, covered: cn ? cHit / cn : 0, p
  };
}
