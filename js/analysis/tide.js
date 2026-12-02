// Tide-corrected reading for a NOAA DART buoy: our own model, fitted to that buoy's own history.
//
//  1. Fit  height(t) = slow drift (piecewise-linear, 2-day knots) + 13 tidal constituents (sin + cos each)
//     to the buoy's last ~40 days of 15-minute readings. Robust (Tukey bisquare) so a tsunami or glitch
//     can't drag the fit. The most recent 3 hours are left out so a developing event can't leak into the fit.
//  2. Residual = reading - fitted tide.  Then remove the local 2.5-hour mean (the "tsunami band" view).
//  3. Each buoy's normal wobble (its 99.9th percentile over the earlier history) sets its own alert threshold.
//
// Only constituents a ~40-day record can separate are used (P1/K1 and K2/S2 need ~6 months).
const CONSTITUENTS = [13.398661, 13.943036, 15.041069, 27.895355, 28.439730, 28.984104, 29.528479, 30.0,
  43.476156, 57.423834, 57.968208, 58.984104, 86.952313]; // Q1 O1 K1 2N2 N2 M2 L2 S2 M3 MN4 M4 MS4 M6 (degrees/hour)

const FIT_DAYS = 40;
const KNOT_DAYS = 2;
const HOLD_OUT_H = 3;
const HP_HALF_H = 1.25;
const MIN_FIT_POINTS = 1500;

// Parse an NDBC ".dart" text file into sorted arrays. Columns: yr mo dy hh mm ss T HEIGHT(m).
// T: 1 = 15-minute data, 2 = 1-minute, 3 = 15-second (the last two appear when NOAA puts a buoy in "event mode").
export function parseDart(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line || line[0] === '#') continue;
    const p = line.trim().split(/\s+/);
    if (p.length < 8) continue;
    const v = parseFloat(p[7]);
    if (!Number.isFinite(v) || v <= 0 || v > 9000) continue;
    const t = Date.UTC(+p[0], +p[1] - 1, +p[2], +p[3], +p[4], +p[5]) / 1000;
    rows.push([t, +p[6], v]);
  }
  rows.sort((a, b) => a[0] - b[0]);
  return { t: Float64Array.from(rows, r => r[0]), type: Uint8Array.from(rows, r => r[1]), v: Float64Array.from(rows, r => r[2]) };
}

function solveSPD(M, b, n) { // Cholesky solve of M x = b (M symmetric positive definite, n x n, row-major)
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = M[i * n + j];
      for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      if (i === j) { if (s <= 0) return null; L[i * n + i] = Math.sqrt(s); } else L[i * n + j] = s / L[j * n + j];
    }
  }
  const y = new Float64Array(n), x = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k]; y[i] = s / L[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; }
  return x;
}

function median(arr) { const a = Float64Array.from(arr).sort(); const n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : NaN; }
function percentile(arr, q) { const a = Float64Array.from(arr).sort(); return a.length ? a[Math.min(a.length - 1, Math.floor(q * (a.length - 1)))] : NaN; }

function designRow(t, model, out) { // fills `out` with the model's basis functions at time t
  const { tmin, tmax, nKnots, t0 } = model;
  const tt = Math.min(Math.max(t, tmin), tmax);
  const f = (tt - tmin) / (tmax - tmin) * (nKnots - 1);
  const i = Math.min(Math.floor(f), nKnots - 2), frac = f - i;
  out.fill(0, 0, nKnots);
  out[i] = 1 - frac; out[i + 1] = frac;
  const hrs = (t - t0) / 3600;
  let k = nKnots;
  for (const sp of CONSTITUENTS) {
    const w = 2 * Math.PI * sp / 360 * hrs;
    out[k++] = Math.cos(w); out[k++] = Math.sin(w);
  }
}

function fitTide(t, v) {
  const n = t.length;
  let tmin = Infinity, tmax = -Infinity, sum = 0;
  for (let i = 0; i < n; i++) { if (t[i] < tmin) tmin = t[i]; if (t[i] > tmax) tmax = t[i]; sum += t[i]; }
  const nKnots = Math.max(2, Math.round((tmax - tmin) / (KNOT_DAYS * 86400)) + 1);
  const model = { tmin, tmax, nKnots, t0: sum / n };
  const p = nKnots + 2 * CONSTITUENTS.length;
  const A = new Float64Array(n * p), row = new Float64Array(p);
  for (let i = 0; i < n; i++) { designRow(t[i], model, row); A.set(row, i * p); }
  const w = new Float64Array(n).fill(1), resid = new Float64Array(n);
  let coef = null;
  for (let iter = 0; iter < 5; iter++) {
    const M = new Float64Array(p * p), b = new Float64Array(p);
    for (let i = 0; i < n; i++) {
      const wi = w[i]; if (wi === 0) continue;
      const base = i * p;
      for (let a = 0; a < p; a++) {
        const wa = wi * A[base + a]; if (wa === 0) continue;
        b[a] += wa * v[i];
        for (let c = 0; c <= a; c++) M[a * p + c] += wa * A[base + c];
      }
    }
    for (let a = 0; a < p; a++) for (let c = a + 1; c < p; c++) M[a * p + c] = M[c * p + a];
    for (let a = 0; a < p; a++) M[a * p + a] += 1e-9 * (M[a * p + a] + 1);
    const x = solveSPD(M, b, p);
    if (!x) return null;
    coef = x;
    for (let i = 0; i < n; i++) { let s = 0; const base = i * p; for (let a = 0; a < p; a++) s += A[base + a] * coef[a]; resid[i] = v[i] - s; }
    const med = median(resid);
    const mad = 1.4826 * median(resid.map(r => Math.abs(r - med))) + 1e-9;
    for (let i = 0; i < n; i++) { const u = (resid[i]) / (4.685 * mad); w[i] = Math.abs(u) < 1 ? (1 - u * u) : 0; }
  }
  model.coef = coef; model.p = p;
  return model;
}

function predictTide(model, t) {
  const row = new Float64Array(model.p); designRow(t, model, row);
  let s = 0; for (let a = 0; a < model.p; a++) s += row[a] * model.coef[a]; return s;
}

// Tide from the 13 constituents alone (no slow drift): c = [cos, sin] pairs in CONSTITUENTS order, t0 = reference time (s).
// The Worker's fast check uses this with the high-pass step, which removes the slow drift and any level offset.
export function tideOnly(c, t0, t) {
  const hrs = (t - t0) / 3600;
  let s = 0;
  for (let k = 0; k < CONSTITUENTS.length; k++) {
    const w = 2 * Math.PI * CONSTITUENTS[k] / 360 * hrs;
    s += c[2 * k] * Math.cos(w) + c[2 * k + 1] * Math.sin(w);
  }
  return s;
}

// Centered moving-average removal on an irregular series (window +-HP_HALF_H hours), via prefix sums.
function highpass(t, r) {
  const n = t.length, cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + r[i];
  const out = new Float64Array(n), half = HP_HALF_H * 3600;
  let lo = 0, hi = 0;
  for (let i = 0; i < n; i++) {
    while (t[lo] < t[i] - half) lo++;
    if (hi < i) hi = i;
    while (hi < n && t[hi] <= t[i] + half) hi++;
    out[i] = r[i] - (cs[hi] - cs[lo]) / (hi - lo);
  }
  return out;
}

// Main entry. `data` comes from parseDart. Returns null if there is not enough history.
// All "cm" values are tide-corrected residuals (reading minus our tide model, local mean removed).
export function analyseBuoy(data) {
  const { t: allT, type, v: allV } = data;
  const reg = []; for (let i = 0; i < allT.length; i++) if (type[i] === 1) reg.push(i);
  if (reg.length < MIN_FIT_POINTS) return null;
  const endT = allT[reg[reg.length - 1]];
  const sel = reg.filter(i => allT[i] > endT - FIT_DAYS * 86400);
  const t = Float64Array.from(sel, i => allT[i]), v = Float64Array.from(sel, i => allV[i]);
  const trainIdx = []; for (let i = 0; i < t.length; i++) if (t[i] < endT - HOLD_OUT_H * 3600) trainIdx.push(i);
  if (trainIdx.length < MIN_FIT_POINTS) return null;
  const model = fitTide(Float64Array.from(trainIdx, i => t[i]), Float64Array.from(trainIdx, i => v[i]));
  if (!model) return null;

  const resid = new Float64Array(t.length);
  for (let i = 0; i < t.length; i++) resid[i] = (v[i] - predictTide(model, t[i])) * 100;
  const hp = highpass(t, resid);

  const quiet = []; for (let i = 0; i < t.length; i++) if (t[i] < endT - 48 * 3600) quiet.push(Math.abs(hp[i]));
  if (quiet.length < 500) return null;
  const p999 = percentile(quiet, 0.999);
  const threshold = Math.max(3, 1.3 * p999);
  const sigma = 1.4826 * median(quiet.map(x => x)); // typical size of |hp| (robust), cm

  const sinceT = endT - 12 * 3600;
  const series = []; for (let i = 0; i < t.length; i++) if (t[i] >= sinceT) series.push({ t: t[i], cm: hp[i] });
  const last6 = series.filter(p => p.t >= endT - 6 * 3600);
  const over = last6.map(p => Math.abs(p.cm) > threshold);
  const consecutive = over.some((o, i) => o && over[i - 1]);
  const peak = last6.reduce((m, p) => Math.max(m, Math.abs(p.cm)), 0);

  // NOAA "event mode": the buoy is reporting every minute or 15 seconds
  const eventT = []; for (let i = 0; i < allT.length; i++) if (type[i] !== 1 && allT[i] > endT - 36 * 3600) eventT.push(i);
  let event = null;
  if (eventT.length) {
    const first = allT[eventT[0]], lastE = allT[eventT[eventT.length - 1]];
    // wave height in the fast data: reading minus its own +-20 minute mean
    const et = Float64Array.from(eventT, i => allT[i]), ev = Float64Array.from(eventT, i => allV[i]);
    let peakCm = 0, j0 = 0, j1 = 0;
    const wave = new Float64Array(et.length);
    for (let i = 0; i < et.length; i++) {
      while (et[j0] < et[i] - 1200) j0++;
      if (j1 < i) j1 = i; while (j1 < et.length && et[j1] <= et[i] + 1200) j1++;
      let s = 0; for (let k = j0; k < j1; k++) s += ev[k];
      wave[i] = (ev[i] - s / (j1 - j0)) * 100;
      peakCm = Math.max(peakCm, Math.abs(wave[i]));
    }
    // Keep at most ~700 points for drawing; in each bin keep the biggest swing so spikes aren't smoothed away
    const bin = Math.max(1, Math.ceil(et.length / 700));
    const wSeries = [];
    for (let i = 0; i < et.length; i += bin) {
      let best = i; for (let k = i; k < Math.min(i + bin, et.length); k++) if (Math.abs(wave[k]) > Math.abs(wave[best])) best = k;
      wSeries.push({ t: et[best], cm: wave[best] });
    }
    event = { from: first, to: lastE, samples: eventT.length, peakCm, series: wSeries };
  }

  // Compact model for the Worker's fast check: tide-only prediction + high-pass, with its own threshold. It runs a little
  // hotter than the full fit near the threshold (checked on 35 buoys), so the threshold is raised 10%.
  const fc = Array.from(model.coef.slice(model.nKnots));
  const rFast = new Float64Array(t.length);
  for (let i = 0; i < t.length; i++) rFast[i] = (v[i] - tideOnly(fc, model.t0, t[i])) * 100;
  const hpFast = highpass(t, rFast), quietFast = [];
  for (let i = 0; i < t.length; i++) if (t[i] < endT - 48 * 3600) quietFast.push(Math.abs(hpFast[i]));
  const fastModel = { t0: Math.round(model.t0 * 1000) / 1000, c: fc.map(x => +x.toPrecision(7)), th: Math.round(Math.max(3, 1.3 * percentile(quietFast, 0.999)) * 110) / 100 };

  const last = reg[reg.length - 1];
  return {
    latest: { t: allT[last], heightM: allV[last], residualCm: hp[hp.length - 1] },
    endT, series, threshold, sigma, p999, peak, consecutive,
    watch: over.some(Boolean), event, fastModel,
    fitPoints: trainIdx.length, spanDays: (endT - t[0]) / 86400
  };
}
