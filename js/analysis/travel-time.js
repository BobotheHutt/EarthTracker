// Tsunami travel times over real ocean depth.
// A tsunami in deep water moves at sqrt(gravity x depth): about 710 km/h over 4,000 m and 870 km/h over 6,000 m, slower in
// shallow water, and it cannot cross land. data/bathy.bin is NOAA's ETOPO 2022 sea-floor height (public domain) squeezed to
// 0.5 degree cells: one byte each, ocean depth in 50 m steps (0 = land), 361 rows from 90S to 90N, 720 columns from 180W.
// From a quake we find the fastest sea route to every cell (Dijkstra) and keep the travel time in hours.
const ROWS = 361, COLS = 720, STEP = 0.5, G = 9.81, MIN_DEPTH_M = 20;
const RAD = Math.PI / 180, R_KM = 6371;
// 8 directions x 2 signs; the "knight" moves keep routes from zig-zagging along the grid.
const MOVES = [];
for (const [dy, dx] of [[0, 1], [1, 0], [1, 1], [1, -1], [1, 2], [1, -2], [2, 1], [2, -1]]) { MOVES.push([dy, dx], [-dy, -dx]); }

let depth = null, speed = null, loading = null;
const fields = new Map();

export const bathyLoaded = () => depth !== null;

export function loadBathy() {
  if (!loading) {
    loading = fetch('data/bathy.bin').then(r => { if (!r.ok) throw new Error('bathymetry HTTP ' + r.status); return r.arrayBuffer(); })
      .then(buf => setBathy(new Uint8Array(buf)))
      .catch(e => { loading = null; throw e; });
  }
  return loading;
}

// Same thing for code that already has the bytes (the GitHub build scripts read data/bathy.bin from disk).
export function setBathy(bytes) {
  if (bytes.length !== ROWS * COLS) throw new Error('unexpected bathymetry size');
  depth = bytes;
  speed = new Float32Array(bytes.length); // km/h; 0 on land
  for (let i = 0; i < bytes.length; i++) if (bytes[i]) speed[i] = Math.sqrt(G * Math.max(bytes[i] * 50, MIN_DEPTH_M)) * 3.6;
}

const rowOf = (lat) => Math.max(0, Math.min(ROWS - 1, Math.round((lat + 90) / STEP)));
const colOf = (lon) => ((Math.round((lon + 180) / STEP) % COLS) + COLS) % COLS;

function hav(lat1, lat2, dLonDeg) {
  const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLonDeg * RAD / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}
// distance in km of every move, from each row
const moveDist = MOVES.map(([dy, dx]) => Float32Array.from({ length: ROWS }, (_, y) => {
  const y2 = y + dy; if (y2 < 0 || y2 >= ROWS) return 0;
  return hav(-90 + y * STEP, -90 + y2 * STEP, dx * STEP);
}));

// nearest ocean cell to a point, looking out a few cells (a quake or buoy can sit on a coarse "land" cell)
export function nearestOcean(lat, lon, maxRing = 10) {
  const y0 = rowOf(lat), x0 = colOf(lon);
  let best = -1, bd = Infinity;
  for (let r = 0; r <= maxRing && best < 0; r++) {
    for (let y = Math.max(0, y0 - r); y <= Math.min(ROWS - 1, y0 + r); y++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = (x0 + dx + COLS) % COLS;
        if (!depth[y * COLS + x]) continue;
        const dd = (y - y0) ** 2 + dx * dx;
        if (dd < bd) { bd = dd; best = y * COLS + x; }
      }
    }
  }
  return best;
}

// Hours from the epicentre to every cell (Infinity = no sea route). Dijkstra with a binary heap.
function solve(src) {
  const N = ROWS * COLS, T = new Float32Array(N).fill(Infinity);
  const heapIdx = new Int32Array(N * 4), heapT = new Float32Array(N * 4);
  let size = 0;
  const push = (i, t) => {
    let k = size++;
    while (k > 0) { const p = (k - 1) >> 1; if (heapT[p] <= t) break; heapT[k] = heapT[p]; heapIdx[k] = heapIdx[p]; k = p; }
    heapT[k] = t; heapIdx[k] = i;
  };
  const pop = () => {
    const top = heapIdx[0], tt = heapT[0]; size--;
    if (size > 0) {
      const t = heapT[size], i = heapIdx[size]; let k = 0;
      for (;;) {
        let c = 2 * k + 1; if (c >= size) break;
        if (c + 1 < size && heapT[c + 1] < heapT[c]) c++;
        if (heapT[c] >= t) break;
        heapT[k] = heapT[c]; heapIdx[k] = heapIdx[c]; k = c;
      }
      heapT[k] = t; heapIdx[k] = i;
    }
    return [top, tt];
  };
  T[src] = 0; push(src, 0);
  while (size > 0) {
    const [u, tu] = pop();
    if (tu > T[u]) continue;
    const y = (u / COLS) | 0, x = u - y * COLS, cu = speed[u];
    for (let m = 0; m < MOVES.length; m++) {
      const y2 = y + MOVES[m][0]; if (y2 < 0 || y2 >= ROWS) continue;
      const v = y2 * COLS + (x + MOVES[m][1] + COLS) % COLS;
      const cv = speed[v]; if (!cv) continue;
      const nt = tu + moveDist[m][y] / (0.5 * (cu + cv));
      if (nt < T[v]) { T[v] = nt; push(v, nt); }
    }
  }
  return T;
}

// Travel-time field for one quake (cached). Null until the depth data has loaded or when the epicentre has no sea nearby.
export function fieldFor(quake) {
  if (!depth) return null;
  if (fields.has(quake.id)) return fields.get(quake.id);
  const src = nearestOcean(quake.lat, quake.lon);
  const field = src < 0 ? null : solve(src);
  fields.set(quake.id, field);
  if (fields.size > 12) fields.delete(fields.keys().next().value);
  return field;
}

// Hours for the wave to reach a point (a buoy), or null if there is no sea route.
export function hoursTo(field, lat, lon) {
  if (!field) return null;
  const c = nearestOcean(lat, lon, 4);
  if (c < 0) return null;
  const t = field[c];
  return Number.isFinite(t) ? t : null;
}

// Contour of the field at `hours`, as polylines of [lat, lon] (marching squares on the 0.5 degree grid, chained into lines).
// Cells that touch land or are out of reach are skipped, so the line stops at coasts instead of crossing them.
export function contour(field, hours, maxLat = 84) {
  // type 0: horizontal edge, 1: vertical edge. Columns are not wrapped, so lines break at the 180 degree seam instead of
  // jumping across the whole map (the map draws three world copies, so the pieces still meet).
  const key = (type, y, x) => (type * ROWS + y) * (COLS + 1) + x;
  const pos = new Map(); // edge key -> [lat, lon]
  const link = new Map(); // edge key -> neighbouring edge keys
  const val = (y, x) => field[y * COLS + ((x % COLS) + COLS) % COLS];
  const point = (type, y, x, a, b) => { // crossing between corners a (first) and b (second) on that edge
    const k = key(type, y, x);
    if (!pos.has(k)) {
      const f = (hours - a) / (b - a);
      pos.set(k, type === 0 ? [-90 + y * STEP, -180 + (x + f) * STEP] : [-90 + (y + f) * STEP, -180 + x * STEP]);
    }
    return k;
  };
  const connect = (k1, k2) => {
    if (!link.has(k1)) link.set(k1, []); if (!link.has(k2)) link.set(k2, []);
    link.get(k1).push(k2); link.get(k2).push(k1);
  };
  const y0 = Math.max(0, rowOf(-maxLat)), y1 = Math.min(ROWS - 2, rowOf(maxLat));
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < COLS; x++) {
      const a = val(y, x), b = val(y, x + 1), c = val(y + 1, x + 1), d = val(y + 1, x); // corners: sw, se, ne, nw
      if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) continue;
      const hit = [];
      if ((a < hours) !== (b < hours)) hit.push(point(0, y, x, a, b));          // south edge
      if ((b < hours) !== (c < hours)) hit.push(point(1, y, x + 1, b, c));      // east edge
      if ((d < hours) !== (c < hours)) hit.push(point(0, y + 1, x, d, c));      // north edge
      if ((a < hours) !== (d < hours)) hit.push(point(1, y, x, a, d));          // west edge
      if (hit.length === 2) connect(hit[0], hit[1]);
      else if (hit.length === 4) { connect(hit[0], hit[1]); connect(hit[2], hit[3]); }
    }
  }
  const used = new Set(), lines = [];
  const walk = (start) => {
    const line = [start]; used.add(start);
    let cur = start;
    for (;;) {
      const nx = (link.get(cur) || []).find(k => !used.has(k));
      if (nx === undefined) break;
      used.add(nx); line.push(nx); cur = nx;
    }
    return line;
  };
  // start from line ends first so open lines are one piece, then the loops
  for (const [k, ns] of link) if (!used.has(k) && ns.length === 1) { const l = walk(k); lines.push(l); }
  for (const k of link.keys()) if (!used.has(k)) lines.push(walk(k));
  return lines.map(l => l.map(k => pos.get(k))).filter(l => l.length > 1);
}
