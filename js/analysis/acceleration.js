// Accelerating energy release, for the Research view (js/map/acceleration-layer.js). The idea (Bufe and Varnes 1993,
// Bowman et al. 1998): before a big quake, the quakes around it release energy faster and faster, so their running total
// of "Benioff strain" (the square root of each quake's energy) bends upward toward the big one instead of rising in a
// straight line. Measured by the curvature C: how well a curve that steepens toward today fits, against a straight line
// (C = rms(curve) / rms(line); 1 = no better than a line, below 0.7 was called accelerating).
// Shared by the daily GitHub job (tools/build-history.mjs, which maps it and tests it) and the backtest
// (tools/backtest-acceleration.mjs).
//
// Settings: M5+ quakes no deeper than 70 km within 200 km over the past 15 years (20+ of them), as in the published
// studies. What the USGS catalogue says (the map frozen at the start of every year 1995-2020, M7+ within 200 km in the
// next 5 years; big ones within 2 years of a bigger one nearby not counted):
// - Before 232 M7+ quakes, 8.6% of places were accelerating (C under 0.7), against 8.3% of all places and times.
// - Accelerating places had 711 M7+ where steady places with as many M5+ quakes in the last 2 years had 1,012 (0.70x).
//   Against their count over the whole window they looked a little better (about 1x, 1.3x for C under 0.5), because a
//   recent burst of quakes bends the curve up and bursts are followed by more quakes anyway (clustering).
// - 0.57-1.10x for windows of 5 or 10 years, 100 or 300 km, M6.5+ or M7.5+, 2 years after, 1995-2005 or 2006-2020.
// Hardebeck, Felzer and Michael (2008) found the same: the acceleration appears just as often where no big quake follows.

export const ACCEL = {
  MIN_MAG: 5, MAX_DEPTH: 70,   // M5+ is complete worldwide from about 1976
  R_KM: 200, YEARS: 15, MIN_N: 20,
  EDGES: [0.5, 0.7, 0.85], ACCEL_C: 0.7,   // groups of C; 0.7 is the published cut-off for "accelerating"
  BIG: 7, H: 5,                // the test: M7+ within R_KM in the next H years
  TEST_FROM: 1995, TEST_STEP: 1, FROM: 1976, RECENT_Y: 2
};
const Y = 365.25 * 86400e3, RAD = Math.PI / 180, ym = (y) => Date.UTC(y, 0, 1);
export const kmBetween = (a1, o1, a2, o2) => {
  const h = Math.sin((a2 - a1) * RAD / 2) ** 2 + Math.cos(a1 * RAD) * Math.cos(a2 * RAD) * Math.sin((o2 - o1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};
// Benioff strain of one quake: sqrt of its energy in joules (log10 E = 1.5 M + 4.8), in units of 10^6
export const benioff = (m) => 10 ** (0.75 * m + 2.4) / 1e6;

// quakes: [{time, mag}] sorted by time, inside [from, to). The running total against a straight line and against
// A + B (to - t)^m with B < 0 (steepening toward `to`), m from 0.1 to 0.9. Returns {c, m, n, slope} (c = 1 when no
// steepening curve beats the line; slope: the line's, per year, for the card).
export function curvature(quakes, from, to) {
  const n = quakes.length;
  if (n < 3) return { c: 1, m: 1, n, slope: 0, line: [0, 0], curve: [0, 0], years: (to - from) / Y };
  const t = new Float64Array(n), e = new Float64Array(n);
  let s = 0;
  for (let i = 0; i < n; i++) { t[i] = (quakes[i].time - from) / Y; s += benioff(quakes[i].mag); e[i] = s; }
  const T = (to - from) / Y;
  const fit = (x) => {   // least squares e = a + b x; returns [rms, b, a]
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += x[i]; sy += e[i]; sxx += x[i] * x[i]; sxy += x[i] * e[i]; }
    const d = n * sxx - sx * sx; if (Math.abs(d) < 1e-12) return [Infinity, 0, 0];
    const b = (n * sxy - sx * sy) / d, a = (sy - b * sx) / n;
    let r = 0; for (let i = 0; i < n; i++) r += (e[i] - a - b * x[i]) ** 2;
    return [Math.sqrt(r / n), b, a];
  };
  const [lin, slope, a0] = fit(t);
  let best = lin, bm = 1, curve = [a0, slope];
  const x = new Float64Array(n);
  for (let m = 0.1; m < 0.95; m += 0.1) {
    for (let i = 0; i < n; i++) x[i] = (T - t[i]) ** m;
    const [r, b, a] = fit(x);
    if (b < 0 && r < best) { best = r; bm = Math.round(m * 10) / 10; curve = [a, b]; }
  }
  // line: e = line[0] + line[1] * years; curve: e = curve[0] + curve[1] * (T - years)^m (m 1: the line)
  return { c: lin > 0 ? best / lin : 1, m: bm, n, slope, line: [a0, slope], curve, years: T };
}

// the counted quakes, oldest first
export function counted(quakes, o = ACCEL) {
  return quakes.filter(q => q.depth <= o.MAX_DEPTH && Math.round(q.mag * 10) / 10 >= o.MIN_MAG)
    .map(q => ({ time: q.time, lat: q.lat, lon: q.lon, mag: Math.round(q.mag * 10) / 10 })).sort((a, b) => a.time - b.time);
}
const cellKey = (lat, lon) => Math.floor(lat) * 1000 + ((Math.floor(lon) % 360) + 360) % 360;
export function grid(qs) {
  const g = new Map();
  for (const q of qs) { const k = cellKey(q.lat, q.lon); let l = g.get(k); if (!l) g.set(k, l = []); l.push(q); }
  return g;
}
// the quakes within r km of (lat, lon) in [from, to), oldest first
export function near(g, lat, lon, r, from, to) {
  const out = [], dl = Math.ceil(r / 111) + 1, dk = Math.min(180, Math.ceil(r / (111 * Math.max(0.05, Math.cos(lat * RAD)))) + 1);
  for (let a = Math.floor(lat) - dl; a <= Math.floor(lat) + dl; a++) for (let b = -dk; b <= dk; b++) {
    const l = g.get(a * 1000 + (((Math.floor(lon) + b) % 360) + 360) % 360);
    if (l) for (const q of l) if (q.time >= from && q.time < to && kmBetween(lat, lon, q.lat, q.lon) <= r) out.push(q);
  }
  return out.sort((a, b) => a.time - b.time);
}
// every 1-degree place with MIN_N+ counted quakes within R_KM in the YEARS before `at`: [[lat, lon, c, m, n]]
export function placesAt(g, at, o = ACCEL) {
  const from = at - o.YEARS * Y, seen = new Set(), out = [];
  for (const [k, l] of g) {
    if (!l.some(q => q.time >= from && q.time < at)) continue;
    const a0 = Math.floor(k / 1000), c0 = k - a0 * 1000, dl = Math.ceil(o.R_KM / 111);
    for (let i = -dl; i <= dl; i++) for (let j = -dl * 2; j <= dl * 2; j++) {
      const a = a0 + i; if (a < -90 || a >= 90) continue;
      const kk = a * 1000 + (((c0 + j) % 360) + 360) % 360; if (seen.has(kk)) continue; seen.add(kk);
      const lat = a + 0.5, c = kk - a * 1000, lon = (c >= 180 ? c - 360 : c) + 0.5;
      const qs = near(g, lat, lon, o.R_KM, from, at);
      if (qs.length < o.MIN_N) continue;
      const f = curvature(qs, from, at);
      out.push([lat, lon, +f.c.toFixed(3), f.m, qs.length]);
    }
  }
  return out;
}

export const cGroup = (c, o = ACCEL) => o.EDGES.findIndex(e => c < e) < 0 ? o.EDGES.length : o.EDGES.findIndex(e => c < e);

// main big quakes (not within 2 years of an equal or bigger one within half its rupture length plus 50 km)
export function mainBig(qs, o = ACCEL) {
  const half = (m) => 10 ** (0.5 * m - 1.8) / 2, bigs = qs.filter(q => q.mag >= o.BIG);
  return bigs.filter((b, i) => { for (let j = i - 1; j >= 0 && b.time - bigs[j].time < 2 * Y; j--) if (bigs[j].mag >= b.mag && kmBetween(bigs[j].lat, bigs[j].lon, b.lat, b.lon) <= half(bigs[j].mag) + 50) return false; return true; });
}

// The test. Forward: every TEST_STEP years from TEST_FROM while H years follow before `now`, every place by group of C:
// did a main big quake come within R_KM in the next H years? Against the place's count over the window (scaled so all
// groups together expect what happened), and, for the accelerating ones (C under 0.7), against steady places that had as
// many quakes in the last RECENT_Y years (a burst of quakes bends the curve up, and busy places have more big ones anyway).
// Before: for each main big quake since TEST_FROM, C at its epicentre up to the day before, against all place-times.
export function testAccel(qs, now, o = ACCEL) {
  const g = grid(qs), gb = grid(mainBig(qs, o)), years = [];
  const groups = Array.from({ length: o.EDGES.length + 1 }, () => ({ n: 0, hit: 0, w: 0 }));
  const bins = [1, 3, 6, 12, Infinity], busy = bins.map(() => ({ an: 0, ah: 0, sn: 0, sh: 0 }));
  for (let T = o.TEST_FROM; ym(T) + o.H * Y <= now; T += o.TEST_STEP) {
    years.push(T);
    const t = ym(T);
    for (const [lat, lon, c, , n] of placesAt(g, t, o)) {
      const x = groups[cGroup(c, o)], hit = near(gb, lat, lon, o.R_KM, t, t + o.H * Y).length ? 1 : 0;
      x.n++; x.w += n; x.hit += hit;
      const k = busy[bins.findIndex(e => near(g, lat, lon, o.R_KM, t - o.RECENT_Y * Y, t).length < e)];
      if (c < o.ACCEL_C) { k.an++; k.ah += hit; } else { k.sn++; k.sh += hit; }
    }
  }
  const hits = groups.reduce((a, x) => a + x.hit, 0), W = groups.reduce((a, x) => a + x.w, 0), all = groups.reduce((a, x) => a + x.n, 0);
  const vsBusy = { hit: busy.reduce((a, k) => a + k.ah, 0), expected: +busy.reduce((a, k) => a + (k.sn ? k.an * k.sh / k.sn : 0), 0).toFixed(1) };
  let nb = 0; const before = groups.map(() => 0);
  for (const b of mainBig(qs, o)) {
    if (b.time < ym(o.TEST_FROM) || b.time >= now) continue;
    const at = b.time - 86400e3, w = near(g, b.lat, b.lon, o.R_KM, at - o.YEARS * Y, at);
    if (w.length < o.MIN_N) continue;
    nb++; before[cGroup(curvature(w, at - o.YEARS * Y, at).c, o)]++;
  }
  return {
    years,
    groups: groups.map(x => ({ n: x.n, hit: x.hit, byWindow: +(hits * x.w / W).toFixed(1), share: +(x.n / all).toFixed(4) })),
    vsBusy, before: { n: nb, groups: before }
  };
}

// What the daily job writes: every place now, and the test.
export function accelerationMap(quakes, now, o = ACCEL) {
  const qs = counted(quakes, o);
  return { places: placesAt(grid(qs), now, o), test: testAccel(qs.filter(q => q.time >= ym(o.FROM)), now, o) };
}
