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
// Size as on the USGS event pages' historic seismicity: 2 px radius at M4 to 15 px at M8. Grey by depth, light for shallow
// and darker for deep (USGS's white-to-black, made lighter for a dark map), so history reads as a background and never
// looks like the coloured live quakes drawn on top.
export const HIST_STYLE = {
  MIN_MAG: 4,
  FILL_ALPHA: 0.8,
  EDGE: 17, EDGE_ALPHA: 0.8, EDGE_PX: 0.75,
  DEPTH_GREY: [[0, 241], [70, 196], [300, 150], [700, 112]],
  TILE_ZOOMS: 4,        // pre-drawn tiles up to this zoom; drawn in the browser from the area files beyond it
  REGION_Z: 5           // area files: one per zoom-5 map tile
};
export const dotRadius = (m) => Math.max(2, Math.min(15, 2 + (m - 4) * 13 / 4));
export function depthGrey(d) {
  const s = HIST_STYLE.DEPTH_GREY;
  if (!(d > s[0][0])) return s[0][1];
  for (let k = 1; k < s.length; k++) if (d <= s[k][0]) return Math.round(s[k - 1][1] + (s[k][1] - s[k - 1][1]) * (d - s[k - 1][0]) / (s[k][0] - s[k - 1][0]));
  return s.at(-1)[1];
}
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
