// The historical catalogue's file format and dot style, shared by the GitHub job that writes the files and draws the
// pre-drawn tiles (tools/build-history.mjs, tools/history-tiles.mjs) and the page that reads them (js/map/history-layer.js),
// so a dot drawn by the browser looks exactly like one drawn into a tile. Plain functions, no DOM, no imports.
//
// File: gzip of
//   "EQH1", uint32 count, float64 time of the first quake (ms), then one column after another:
//   seconds since the previous quake (LEB128 varint; quakes in time order), latitude x100 (int16), longitude x100 (int16),
//   depth x10 km (int16), magnitude x100 (uint16).
// About 9 bytes a quake before gzip; no event ids (a click looks the quake up at USGS by its time instead).

const MAGIC = 0x31485145;   // "EQH1" little-endian

export function encodeQuakes(quakes) {
  const q = [...quakes].sort((a, b) => a.time - b.time), n = q.length;
  const t0 = n ? Math.round(q[0].time / 1000) * 1000 : 0;
  const varints = [];
  let prev = t0 / 1000;
  for (const e of q) { const s = Math.round(e.time / 1000); let d = Math.max(0, s - prev); prev = Math.max(prev, s); do { let b = d % 128; d = Math.floor(d / 128); varints.push(d ? b | 128 : b); } while (d); }
  const buf = new ArrayBuffer(16 + varints.length + n * 8), v = new DataView(buf), u8 = new Uint8Array(buf);
  v.setUint32(0, MAGIC, true); v.setUint32(4, n, true); v.setFloat64(8, t0, true);
  u8.set(varints, 16);
  let o = 16 + varints.length;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, Math.round(x)));
  for (const e of q) { v.setInt16(o, clamp(e.lat * 100, -9000, 9000), true); o += 2; }
  for (const e of q) { v.setInt16(o, clamp((((e.lon + 180) % 360 + 360) % 360 - 180) * 100, -18000, 18000), true); o += 2; }
  for (const e of q) { v.setInt16(o, clamp((Number.isFinite(e.depth) ? e.depth : 10) * 10, -32768, 32767), true); o += 2; }
  for (const e of q) { v.setUint16(o, clamp(e.mag * 100, 0, 65535), true); o += 2; }
  return u8;
}

// -> { n, time: Float64Array (ms), lat, lon, depth, mag: Float32Array }
export function decodeQuakes(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (v.getUint32(0, true) !== MAGIC) throw new Error('not a historical quake file');
  const n = v.getUint32(4, true), t0 = v.getFloat64(8, true);
  const time = new Float64Array(n), lat = new Float32Array(n), lon = new Float32Array(n), depth = new Float32Array(n), mag = new Float32Array(n);
  let o = 16, s = t0 / 1000;
  for (let i = 0; i < n; i++) { let d = 0, mul = 1, b; do { b = u8[o++]; d += (b & 127) * mul; mul *= 128; } while (b & 128); s += d; time[i] = s * 1000; }
  for (let i = 0; i < n; i++, o += 2) lat[i] = v.getInt16(o, true) / 100;
  for (let i = 0; i < n; i++, o += 2) lon[i] = v.getInt16(o, true) / 100;
  for (let i = 0; i < n; i++, o += 2) depth[i] = v.getInt16(o, true) / 10;
  for (let i = 0; i < n; i++, o += 2) mag[i] = v.getUint16(o, true) / 100;
  return { n, time, lat, lon, depth, mag };
}

// --- the dot style (sizes in CSS pixels) ---
// The site's own four magnitude colours (magColor in js/util.js: purple, blue, orange, red), moved up the scale to fit a
// catalogue that starts at M4: purple M4.0-4.9, blue M5.0-5.9, orange M6.0-6.9, red M7.0+ (each step about ten times
// rarer, so the big ones stand out). Filled and outlined like the live dots. Copied here so this file has no imports;
// test-history.mjs checks they are the site's colours. Size as on the USGS event pages'
// historic seismicity: 2 px radius at M4 to 15 px at M8 (the live sizes, 10 px at M4, would merge half a million dots
// into solid blobs).
export const HIST_STYLE = {
  MIN_MAG: 4,
  FILL_ALPHA: 0.6, EDGE_ALPHA: 1, EDGE_PX: 0.5,   // outline in the fill's colour, 1 px wide, as the live dots
  TILE_ZOOMS: 4,        // pre-drawn tiles up to this zoom; drawn in the browser from the area files beyond it
  REGION_Z: 5           // area files: one per zoom-5 map tile
};
export const dotRadius = (m) => Math.max(2, Math.min(15, 2 + (m - 4) * 13 / 4));
export const HIST_COLORS = ['#a855f7', '#38bdf8', '#f59e0b', '#ef4444'];   // M4, M5, M6, M7+
export const colorIndex = (m) => (m >= 7 ? 3 : m >= 6 ? 2 : m >= 5 ? 1 : 0);
export const dotColorHex = (m) => HIST_COLORS[colorIndex(m)];
export const dotColor = (m) => { const h = dotColorHex(m); return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); };
// Web Mercator, in pixels of a 256-pixel-tile world at zoom z
export function mercPx(lat, lon, z) {
  const n = 256 * 2 ** z, s = Math.sin(Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180);
  return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}
// The zoom-5 area a point is in: "x_y"
export function regionOf(lat, lon) {
  const [x, y] = mercPx(lat, lon, HIST_STYLE.REGION_Z), n = 2 ** HIST_STYLE.REGION_Z;
  return `${Math.min(n - 1, Math.max(0, Math.floor(x / 256)))}_${Math.min(n - 1, Math.max(0, Math.floor(y / 256)))}`;
}

// --- the heat map file (the Heat button while Historical is on) ---
// Every M4+ quake since 1900 summed into half-degree cells, each quake weighted by size exactly as the live heat map
// weighs it (js/map/map-core.js refreshHeat), so both read the same way. Rewritten each day with this year's quakes.
// File: gzip of "EQHM", uint32 count, float32 cell size (degrees), then columns: row (uint16, from 90 S), column
// (uint16, from 180 W), summed weight x10 (uint32). About 110 KB for the whole catalogue.
const HEAT_MAGIC = 0x4d485145;   // "EQHM"
export const HEAT_CELL = 0.5;
export const heatWeight = (m) => 0.15 + 0.85 * Math.min(1, Math.max(0, (m - 1) / 6)) ** 1.5;

export function encodeHeat(quakes, cell = HEAT_CELL) {
  const cols = Math.round(360 / cell), rows = Math.round(180 / cell), g = new Map();
  for (const q of quakes) {
    const r = Math.min(rows - 1, Math.max(0, Math.floor((q.lat + 90) / cell)));
    const c = ((Math.floor((q.lon + 180) / cell) % cols) + cols) % cols;
    const k = r * cols + c;
    g.set(k, (g.get(k) || 0) + heatWeight(q.mag));
  }
  const keys = [...g.keys()].sort((a, b) => a - b), n = keys.length;
  const buf = new ArrayBuffer(12 + n * 8), v = new DataView(buf);
  v.setUint32(0, HEAT_MAGIC, true); v.setUint32(4, n, true); v.setFloat32(8, cell, true);
  let o = 12;
  for (const k of keys) { v.setUint16(o, Math.floor(k / cols), true); o += 2; }
  for (const k of keys) { v.setUint16(o, k % cols, true); o += 2; }
  for (const k of keys) { v.setUint32(o, Math.round(g.get(k) * 10), true); o += 4; }
  return new Uint8Array(buf);
}

// -> { n, cell, lat, lon (cell centres), weight: Float32Array }
export function decodeHeat(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (v.getUint32(0, true) !== HEAT_MAGIC) throw new Error('not a historical heat file');
  const n = v.getUint32(4, true), cell = v.getFloat32(8, true);
  const lat = new Float32Array(n), lon = new Float32Array(n), weight = new Float32Array(n);
  let o = 12;
  for (let i = 0; i < n; i++, o += 2) lat[i] = -90 + (v.getUint16(o, true) + 0.5) * cell;
  for (let i = 0; i < n; i++, o += 2) lon[i] = -180 + (v.getUint16(o, true) + 0.5) * cell;
  for (let i = 0; i < n; i++, o += 4) weight[i] = v.getUint32(o, true) / 10;
  return { n, cell, lat, lon, weight };
}
