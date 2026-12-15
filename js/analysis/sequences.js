// Earthquake sequences: which quakes belong together, and what kind of sequence they form.
// Plain functions with no DOM and no imports, so they run in the page's background thread, in Node and in the backtest.
//
// 1. Link each quake to the earlier quake that most plausibly triggered it: nearest-neighbour linkage (Baiesi & Paczuski
//    2004; Zaliapin & Ben-Zion 2008, 2013). For every earlier quake i, the "distance" to quake j is
//        eta = (time apart, years) x (distance apart, km)^DF x 10^(-B x magnitude of i)
//    and j's parent is the earlier quake with the smallest eta. Bigger quakes reach farther and for longer, so an M7 can claim
//    an aftershock 100 km and a day later while an M1 only claims one a kilometre or two and minutes later. If even the
//    best eta is above the cut-off, j is background (not triggered by anything we can see).
// 2. Linked quakes form trees; each tree with enough quakes is a sequence. Sequences never overlap, follow the fault's shape,
//    and don't depend on the order the quakes arrive in.
// 3. Each sequence is labelled:
//      aftershocks  one dominant quake (at least MAIN_GAP above the next largest). Quakes before it are its foreshocks
//                   (Ridgecrest 2019: an M6.4, then the M7.1 and its aftershocks); foreShare says how much came before.
//      growing      the newest quarter of the sequence beats everything before it by GROW_STEP or more (sizes rising);
//                   never a prediction
//      swarm        no dominant quake: activity without a clear main event (typically volcanic, geothermal or fluid-driven)
//    and marked active when it had ACTIVE_MIN or more quakes in the last 3 hours.
// "Context" quakes (for example M4.5+ from the past week) may be parents and mainshocks but are not counted as recent activity,
// so the aftershocks of a big quake from two days ago are still recognised as aftershocks.
export const SEQ = {
  DF: 1.6,               // fractal dimension of epicentres
  B: 1.0,                // Gutenberg-Richter b-value
  LOG_ETA0: -5,          // link cut-off: log10(eta) below this = triggered
  R_MIN_KM: 0.5,         // epicentres closer than this count as this far (location error)
  T_MIN_S: 1,            // quakes closer in time than this count as this far apart
  MIN_EVENTS: 4,         // quakes (in the window) needed to call a tree a sequence
  MAIN_GAP: 0.6,         // aftershocks: mainshock at least this much bigger than the next largest
  GROW_STEP: 0.5,        // growing: the newest quarter's biggest beats everything before it by at least this
  GROW_MIN: 5,
  ACTIVE_MS: 3 * 3600e3, // active: ACTIVE_MIN quakes in the last 3 hours
  ACTIVE_MIN: 4
};

const YEAR_S = 365.25 * 86400, RAD = Math.PI / 180;

function km(lat1, lon1, lat2, lon2) {
  const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lon2 - lon1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Wells & Coppersmith (1994) subsurface rupture length, all slip types. Used only as a sanity limit on how far a link can reach.
const ruptureKm = (m) => 10 ** (-2.44 + 0.59 * m);
const maxLinkKm = (m) => 20 + 2 * ruptureKm(m);

const valid = (q) => q && Number.isFinite(q.time) && Number.isFinite(q.mag) && Number.isFinite(q.lat) && Number.isFinite(q.lon);
const byTime = (a, b) => a.time - b.time || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);

// Nearest-neighbour parents. Returns the quakes sorted by time, each one's parent index (-1 = background) and log10(eta).
export function linkParents(quakes, opts = {}) {
  const o = { ...SEQ, ...opts };
  const q = quakes.filter(valid).sort(byTime);
  const n = q.length, parent = new Int32Array(n).fill(-1), logEta = new Float64Array(n).fill(Infinity);
  const prod = q.map(e => 10 ** (-o.B * e.mag)), eta0 = 10 ** o.LOG_ETA0, rMinDf = o.R_MIN_KM ** o.DF;
  for (let j = 1; j < n; j++) {
    let best = Infinity, bi = -1;
    for (let i = j - 1; i >= 0; i--) {
      const scale = Math.max(o.T_MIN_S, (q[j].time - q[i].time) / 1000) / YEAR_S * prod[i];
      if (scale * rMinDf >= best) continue;                              // can't beat the best even at zero distance
      const dLat = 111.19 * Math.abs(q[j].lat - q[i].lat);
      if (scale * Math.max(o.R_MIN_KM, dLat) ** o.DF >= best) continue;  // latitude alone already too far
      const r = km(q[i].lat, q[i].lon, q[j].lat, q[j].lon);
      if (r > maxLinkKm(q[i].mag)) continue;
      const e = scale * Math.max(o.R_MIN_KM, r) ** o.DF;
      if (e < best) { best = e; bi = i; }
    }
    if (bi >= 0) logEta[j] = Math.log10(best);
    if (best < eta0) parent[j] = bi;
  }
  return { q, parent, logEta };
}

// Convex hull (Andrew's monotone chain) of [x, y] points; returns the hull's points in order.
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const pt of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], pt) <= 0) lo.pop(); lo.push(pt); }
  for (let i = p.length - 1; i >= 0; i--) { const pt = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], pt) <= 0) up.pop(); up.push(pt); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// Sequences among `quakes` (the live window) at time nowMs, with optional `context` quakes (older or bigger ones that may be
// parents). Returns sequences, most interesting first: active ones, then the biggest.
export function findSequences(quakes, nowMs = Date.now(), opts = {}) {
  const o = { ...SEQ, ...opts };
  const inWindow = new Set(quakes.filter(valid).map(e => String(e.id)));
  const all = quakes.concat((o.context || []).filter(c => valid(c) && !inWindow.has(String(c.id))));
  const { q, parent } = linkParents(all, o);
  const root = new Int32Array(q.length).fill(-1);
  const rootOf = (i) => {               // iterative, so a long chain of linked quakes can't overflow the stack
    const path = []; let k = i;
    while (root[k] < 0 && parent[k] >= 0) { path.push(k); k = parent[k]; }
    const r = root[k] >= 0 ? root[k] : k;
    root[k] = r; for (const p of path) root[p] = r;
    return r;
  };
  const groups = new Map();
  for (let i = 0; i < q.length; i++) { const r = rootOf(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(q[i]); }

  const out = [];
  for (const evs of groups.values()) {
    const live = evs.filter(e => inWindow.has(String(e.id)));
    if (live.length < o.MIN_EVENTS) continue;
    // evs is in time order. Mainshock = the biggest (earliest on a tie).
    let mi = 0; for (let i = 1; i < evs.length; i++) if (evs[i].mag > evs[mi].mag) mi = i;
    const main = evs[mi];
    let second = -Infinity; for (let i = 0; i < evs.length; i++) if (i !== mi && evs[i].mag > second) second = evs[i].mag;
    const gap = main.mag - second, others = evs.length - 1;
    const fracAfter = others ? (evs.length - 1 - mi) / others : 0;
    const q3 = Math.floor(evs.length * 0.75);
    let early = -Infinity, late = -Infinity;
    for (let i = 0; i < evs.length; i++) { if (i < q3) early = Math.max(early, evs[i].mag); else late = Math.max(late, evs[i].mag); }
    const type = gap >= o.MAIN_GAP ? 'aftershocks'
      : evs.length >= o.GROW_MIN && late - early >= o.GROW_STEP ? 'growing' : 'swarm';
    const recent = live.filter(e => e.time >= nowMs - o.ACTIVE_MS).length;
    // Outline: hull of the live quakes plus the mainshock, longitudes unwrapped around the mainshock so it never splits at 180
    const unwrap = (lon) => lon - 360 * Math.round((lon - main.lon) / 360);
    const pts = live.concat(inWindow.has(String(main.id)) ? [] : [main]).map(e => [unwrap(e.lon), e.lat]);
    const lat = live.reduce((s, e) => s + e.lat, 0) / live.length, lonU = live.reduce((s, e) => s + unwrap(e.lon), 0) / live.length;
    out.push({
      id: `seq-${main.id}`, type, active: recent >= o.ACTIVE_MIN, recent3h: recent,
      n: live.length, nBelowM1: live.filter(e => e.mag < 1).length, maxMag: Math.max(...live.map(e => e.mag)),
      main: { id: main.id, mag: main.mag, time: main.time, lat: main.lat, lon: main.lon, place: main.place, inWindow: inWindow.has(String(main.id)) },
      gap: Number.isFinite(gap) ? gap : null, fracAfter, foreShare: 1 - fracAfter, start: live[0].time, end: live[live.length - 1].time,
      lat, lon: ((lonU + 540) % 360) - 180,
      outline: hull(pts).map(([x, y]) => [y, x]),
      events: live
    });
  }
  return out.sort((a, b) => (b.active - a.active) || b.n - a.n || b.maxMag - a.maxMag);
}
