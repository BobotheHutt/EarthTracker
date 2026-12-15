// TEMPORARY: measures what pre-drawn tiles of the historical catalogue would cost (count, bytes per zoom), and how many
// quakes fall in each zoom-6 tile (for switching to real dots). Draws circles into RGBA and encodes PNG with node:zlib.
import fs from 'node:fs';
import zlib from 'node:zlib';
const raw = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const Q = raw.rows.sort((a, b) => a[4] - b[4]);   // small first, big drawn on top
const PX = 512;                                    // 256 css px at 2x
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(rgba) {
  const raw = Buffer.alloc((PX * 4 + 1) * PX);
  for (let y = 0; y < PX; y++) { raw[y * (PX * 4 + 1)] = 0; rgba.copy(raw, y * (PX * 4 + 1) + 1, y * PX * 4, (y + 1) * PX * 4); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(PX, 0); ih.writeUInt32BE(PX, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const colour = (d) => d < 70 ? [255, 210, 80] : d < 300 ? [80, 200, 255] : [200, 110, 255];
const radius = (m) => 2 * Math.max(1, 2 + (m - 4) * 13 / 4);   // 2 px at M4 to 15 px at M8 (USGS), x2
const merc = (lat, lon, z) => { const n = 256 * 2 ** z, s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180); return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
for (let z = 0; z <= +(process.argv[3] || 7); z++) {
  const t0 = Date.now(), tiles = new Map();
  for (const q of Q) {
    const [x, y] = merc(q[1], q[2], z), r = radius(q[4]) / 2;   // css px
    for (let tx = Math.floor((x - r) / 256); tx <= Math.floor((x + r) / 256); tx++) for (let ty = Math.floor((y - r) / 256); ty <= Math.floor((y + r) / 256); ty++) {
      const n = 2 ** z; if (ty < 0 || ty >= n) continue; const k = ((tx % n + n) % n) * n + ty;
      let l = tiles.get(k); if (!l) tiles.set(k, l = []); l.push(q, (x - tx * 256) * 2, (y - ty * 256) * 2);
    }
  }
  let bytes = 0, max = 0, n = 0; const sizes = [];
  for (const l of tiles.values()) {
    const img = Buffer.alloc(PX * PX * 4);
    for (let i = 0; i < l.length; i += 3) {
      const q = l[i], cx = l[i + 1], cy = l[i + 2], r = radius(q[4]), [R, G, B] = colour(q[3]);
      for (let py = Math.max(0, Math.floor(cy - r - 1)); py <= Math.min(PX - 1, Math.ceil(cy + r + 1)); py++) for (let px = Math.max(0, Math.floor(cx - r - 1)); px <= Math.min(PX - 1, Math.ceil(cx + r + 1)); px++) {
        const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
        const edge = Math.max(0, Math.min(1, r + 0.5 - d)); if (!edge) continue;
        const ring = d > r - 1.5 ? 1 : 0, o = (py * PX + px) * 4, a = edge * 0.85;
        const c = ring ? [30, 30, 30] : [R, G, B];
        for (let k = 0; k < 3; k++) img[o + k] = Math.round(img[o + k] * (1 - a) + c[k] * a);
        img[o + 3] = Math.round(img[o + 3] * (1 - a) + 255 * a);
      }
    }
    const b = png(img).length; bytes += b; max = Math.max(max, b); n++; sizes.push(b);
  }
  sizes.sort((a, b) => a - b);
  console.log(`z${z}: ${n} of ${4 ** z} tiles have quakes, ${(bytes / 1e6).toFixed(1)} MB, median ${(sizes[n >> 1] / 1024).toFixed(0)} KB, max ${(max / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (z === 6) {
    const counts = [...tiles.values()].map(l => l.length / 3).sort((a, b) => a - b);
    console.log(`  quakes per zoom-6 tile: median ${counts[counts.length >> 1]}, 90% ${counts[Math.floor(counts.length * 0.9)]}, 99% ${counts[Math.floor(counts.length * 0.99)]}, max ${counts.at(-1)}`);
  }
}
