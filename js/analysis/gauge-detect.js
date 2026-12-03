// Finding tsunami-like waves in coastal sea-level gauges (IOC Sea Level Station Monitoring Facility).
// Used by tools/build-gauges.mjs on GitHub; plain functions with no DOM so they also run in Node and can be tested.
//
// The idea, tested on real data (the 2025 Kamchatka M8.8 tsunami, three other tsunamis and four ordinary days):
//   1. Take a gauge's readings, average them into 2-minute bins and subtract a smooth curve (a 2-hour quadratic fit), which
//      removes the tide and leaves the 10 to 60 minute motion where tsunamis live.
//   2. Call a rise-and-fall a "wave" only if it is big for THIS gauge: at least 15 cm, 8x the gauge's usual wobble and 2x the
//      biggest wave it made in the previous day. That is what keeps sloshing harbours from crying wolf.
//   3. Each gauge earns evidence points (1 to 2 for how big, times 1.5 for two or more waves). Gauges within 300 km whose waves
//      peak within 40 minutes of each other pool their points, and a quiet healthy gauge within 100 km takes half a point away.
//      A gauge on its own can earn at most 3 points, so at the 4 we require it never confirms alone; two neighbours need one good
//      wave each; three neighbours can be smaller. (A lone gauge's biggest recent wave is still shown on its card.)
//   4. With a big quake in play the wave must also arrive no earlier than the sea-route model allows (see tsunami-context.js).
// Residuals are only trusted about 60 minutes behind the newest reading (the smoothing needs data on both sides).
export const BIN = 2;                 // minutes per bin
export const HALF = 30;               // smoothing half-window in bins (61 bins = 122 minutes)
export const WIN = 90;                // a detection window: 90 bins = 3 hours
export const STEP = 15;               // windows start every 15 bins = 30 minutes
export const K = 8, AMIN = 0.15, M = 2;  // threshold = max(K x sigma, AMIN metres, M x biggest earlier wave)
export const MAX_WAVE = 15;           // metres
export const NEED_TSUNAMI = 4, NEED_UNUSUAL = 6;
export const NEIGHBOUR_KM = 300, NEAR_KM = 100, DT_MIN = 40;

// Savitzky-Golay smoothing weights for a quadratic over 2*HALF+1 points.
const SG = Float64Array.from({ length: 2 * HALF + 1 }, (_, i) => {
  const k = i - HALF, m = HALF;
  return 3 * (3 * m * m + 3 * m - 1 - 5 * k * k) / ((2 * m + 1) * (2 * m + 3) * (2 * m - 1));
});

const median = (a) => { const b = Array.from(a).sort((x, y) => x - y); const n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : NaN; };

// points: [[minute since 1970, level in metres], ...]. Returns residual per 2-minute bin from minute t0Min (NaN = no trustworthy value),
// or null if the series has too many holes.
export function residuals(points, t0Min, t1Min) {
  const n = Math.floor((t1Min - t0Min) / BIN);
  if (n < 2 * HALF + 10) return null;
  const sum = new Float64Array(n), cnt = new Uint16Array(n);
  for (const [t, v] of points) {
    const i = Math.floor((t - t0Min) / BIN);
    if (i >= 0 && i < n && Number.isFinite(v)) { sum[i] += v; cnt[i]++; }
  }
  const g = new Float64Array(n).fill(NaN);
  let have = 0;
  for (let i = 0; i < n; i++) if (cnt[i]) { g[i] = sum[i] / cnt[i]; have++; }
  if (have < n * 0.8) return null;
  // fill holes up to 10 minutes by straight lines; longer holes stay NaN
  const filled = Float64Array.from(g), hole = new Uint8Array(n);
  let i = 0;
  while (i < n) {
    if (Number.isFinite(g[i])) { i++; continue; }
    let j = i; while (j < n && !Number.isFinite(g[j])) j++;
    const a = i > 0 ? g[i - 1] : NaN, b = j < n ? g[j] : NaN;
    if ((j - i) * BIN <= 10 && Number.isFinite(a) && Number.isFinite(b)) for (let k = i; k < j; k++) filled[k] = a + (b - a) * (k - i + 1) / (j - i + 1);
    else for (let k = i; k < j; k++) hole[k] = 1;
    i = j;
  }
  const fin = []; for (let k = 0; k < n; k++) if (!hole[k] && Number.isFinite(filled[k])) fin.push(filled[k]);
  const med = median(fin);
  for (let k = 0; k < n; k++) if (hole[k] || !Number.isFinite(filled[k])) filled[k] = med;
  const res = new Float64Array(n).fill(NaN);
  for (let k = HALF; k < n - HALF; k++) {
    let s = 0; for (let q = -HALF; q <= HALF; q++) s += SG[q + HALF] * filled[k + q];
    res[k] = filled[k] - s;
  }
  // 3-bin median to drop single bad readings; then blank everything near a hole
  const out = new Float64Array(n).fill(NaN);
  for (let k = HALF; k < n - HALF; k++) {
    const a = res[k - 1], b = res[k], c = res[k + 1];
    out[k] = Number.isFinite(a) && Number.isFinite(c) ? Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)) : b;
  }
  for (let k = 0; k < n; k++) if (hole[k]) for (let q = Math.max(0, k - 1); q <= Math.min(n - 1, k + 1); q++) out[q] = NaN;
  return out;
}

// the gauge's usual wobble: robust standard deviation of its residual, never under 1 cm
export function robustSigma(res) {
  const r = []; for (const v of res) if (Number.isFinite(v)) r.push(v);
  if (r.length < 30) return 0.01;
  const m = median(r), mad = median(r.map(v => Math.abs(v - m)));
  return Math.max(0.01, 1.4826 * mad);
}

// Rise-and-falls in res[a..b): alternate peaks and troughs (peaks closer than 3 bins merged, small ripples under thr/2 ignored),
// and keep the swings between neighbours that are at least thr tall. Returns [{bin, h}] with bin = middle of the swing.
export function findWaves(res, a, b, thr) {
  const x = []; for (let i = a; i < b; i++) x.push(Number.isFinite(res[i]) ? res[i] : 0);
  const n = x.length, prom = thr / 2;
  const peaks = (sign) => {
    const y = sign > 0 ? x : x.map(v => -v), cand = [];
    for (let i = 1; i < n - 1; i++) if (y[i] > y[i - 1] && y[i] >= y[i + 1]) {
      let lm = y[i], r = i - 1; while (r >= 0 && y[r] <= y[i]) { lm = Math.min(lm, y[r]); r--; }
      let rm = y[i], q = i + 1; while (q < n && y[q] <= y[i]) { rm = Math.min(rm, y[q]); q++; }
      const lbase = r >= 0 ? lm : y[i] - (y[i] - lm), rbase = q < n ? rm : y[i] - (y[i] - rm);
      if (y[i] - Math.max(lbase, rbase) >= prom) cand.push(i);
    }
    cand.sort((p, q) => y[q] - y[p]);
    const keep = [];
    for (const p of cand) if (keep.every(k => Math.abs(k - p) >= 3)) keep.push(p);
    return keep;
  };
  const ex = [...peaks(1).map(i => ({ i, v: x[i], s: 1 })), ...peaks(-1).map(i => ({ i, v: x[i], s: -1 }))].sort((p, q) => p.i - q.i);
  const alt = [];
  for (const e of ex) {
    const last = alt[alt.length - 1];
    if (last && last.s === e.s) { if ((e.s > 0 && e.v > last.v) || (e.s < 0 && e.v < last.v)) alt[alt.length - 1] = e; } else alt.push(e);
  }
  const out = [];
  for (let k = 0; k + 1 < alt.length; k++) { const h = Math.abs(alt[k].v - alt[k + 1].v); if (h >= thr) out.push({ bin: a + (alt[k].i + alt[k + 1].i) / 2, h }); }
  return out;
}

// What a gauge normally does: sigma and the biggest wave in any 3-hour window of a (quiet) reference stretch.
export function referenceStats(res) {
  const sigma = robustSigma(res);
  let href = 0;
  for (let s = 0; s + WIN <= res.length; s += 45) {
    let fin = 0; for (let i = s; i < s + WIN; i++) if (Number.isFinite(res[i])) fin++;
    if (fin < WIN * 0.7) continue;
    for (const w of findWaves(res, s, s + WIN, Math.max(0.03, 3 * sigma))) href = Math.max(href, w.h);
  }
  return { sigma, href };
}

export const thresholdFor = (ref) => Math.max(K * ref.sigma, AMIN, M * ref.href);

// Evidence from one gauge in one window, or null.
export function windowEvidence(res, s, T) {
  let fin = 0; for (let i = s; i < s + WIN; i++) if (Number.isFinite(res[i])) fin++;
  if (fin < WIN * 0.7) return null;
  const w = findWaves(res, s, s + WIN, T);
  if (!w.length) return null;
  let best = w[0]; for (const q of w) if (q.h > best.h) best = q;
  if (best.h > MAX_WAVE) return null;     // no real tsunami swing at a gauge is this big: a faulty sensor
  return { e: Math.min(2, best.h / T) * (w.length >= 2 ? 1.5 : 1), bin: best.bin, h: best.h, n: w.length };
}

// For every window: pool agreeing neighbours into clusters and keep the ones with enough points.
// gauges: [{ code, res (Float64Array), T, nb: [indices within 300 km], near: [indices within 100 km] }]; windows start at the given bins.
// gate(codeIndex, peakBin) may veto a gauge's wave (the sea-route arrival check). Returns Map index -> first confirmation.
export function scan(gauges, starts, need, gate) {
  const confirmed = new Map();
  for (const s of starts) {
    const ev = new Map();
    gauges.forEach((g, i) => {
      if (!g.res || !g.T) return;
      const e = windowEvidence(g.res, s, g.T);
      if (!e) return;
      if (gate && !gate(i, e.bin)) return;
      ev.set(i, e);
    });
    const seen = new Set();
    for (const i of ev.keys()) {
      if (seen.has(i)) continue;
      const comp = [i]; seen.add(i);
      const queue = [i];
      while (queue.length) {
        const x = queue.pop();
        for (const y of gauges[x].nb) if (ev.has(y) && !seen.has(y) && Math.abs(ev.get(y).bin - ev.get(x).bin) * BIN <= DT_MIN) { seen.add(y); comp.push(y); queue.push(y); }
      }
      let E = comp.reduce((a, x) => a + ev.get(x).e, 0);
      for (const x of comp) for (const y of gauges[x].near) if (gauges[y].res && !ev.has(y)) E -= 0.5;
      if (E >= need) for (const x of comp) if (!confirmed.has(x)) confirmed.set(x, { ...ev.get(x), E, start: s });
    }
  }
  return confirmed;
}
