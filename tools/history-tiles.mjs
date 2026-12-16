// Pre-drawn tiles of the historical catalogue (Node only): 512 x 512 pixel palette PNGs (256 CSS pixels at 2x, sharp on phones
// and Retina screens), with the dot style of js/analysis/history-codec.js.
// No packages: circles are drawn into a buffer and the PNG is written with node:zlib.
import zlib from 'node:zlib';
import { HIST_STYLE, HIST_COLORS, dotRadius, dotColor, mercPx } from '../js/analysis/history-codec.js';

const PX = 512, SCALE = 2;
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
// Every dot is one of four colours (history-codec.js), so each pixel is stored as one of 256 palette entries: 4 colours x
// 64 opacities (an 8-bit palette PNG, a quarter of RGBA's size). Where dots of two colours overlap, the pixel takes the
// nearer colour (big quakes are drawn last, so they win).
const COLORS = HIST_COLORS.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
const PALETTE = Buffer.alloc(256 * 3), TRNS = Buffer.alloc(256);
for (let c = 0; c < 4; c++) for (let a = 0; a < 64; a++) {
  const i = c * 64 + a;
  for (let k = 0; k < 3; k++) PALETTE[i * 3 + k] = COLORS[c][k];
  TRNS[i] = Math.round(a * 255 / 63);
}
function png(px) {
  const row = PX + 1, raw = Buffer.alloc(row * PX);
  for (let y = 0; y < PX; y++) {
    raw[y * row] = 0;
    for (let x = 0; x < PX; x++) {
      const k = (y * PX + x) * 4, a = px[k + 3];
      if (a < 1 / 126) { raw[y * row + 1 + x] = 0; continue; }
      let best = 0, bd = Infinity;
      for (let c = 0; c < 4; c++) { let d = 0; for (let j = 0; j < 3; j++) d += (px[k + j] / a * 255 - COLORS[c][j]) ** 2; if (d < bd) { bd = d; best = c; } }
      raw[y * row + 1 + x] = best * 64 + Math.max(1, Math.min(63, Math.round(a * 63)));
    }
  }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(PX, 0); ih.writeUInt32BE(PX, 4); ih[8] = 8; ih[9] = 3;   // 8-bit palette
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('PLTE', PALETTE), chunk('tRNS', TRNS),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function over(px, k, rgb, a) {   // paint colour rgb (0-255) with alpha a over pixel k
  for (let c = 0; c < 3; c++) px[k + c] = rgb[c] / 255 * a + px[k + c] * (1 - a);
  px[k + 3] = a + px[k + 3] * (1 - a);
}

// Every non-empty tile at zoom z: Map "x/y" -> PNG. quakes: {lat, lon, depth, mag}, drawn smallest first (big ones on top).
export function drawZoom(quakes, z) {
  const n = 2 ** z, bins = new Map();
  const order = [...quakes].sort((a, b) => a.mag - b.mag);
  for (const q of order) {
    const [x, y] = mercPx(q.lat, q.lon, z), r = dotRadius(q.mag) + HIST_STYLE.EDGE_PX;
    for (let tx = Math.floor((x - r) / 256); tx <= Math.floor((x + r) / 256); tx++) {
      for (let ty = Math.max(0, Math.floor((y - r) / 256)); ty <= Math.min(n - 1, Math.floor((y + r) / 256)); ty++) {
        const key = `${((tx % n) + n) % n}/${ty}`;
        let b = bins.get(key); if (!b) bins.set(key, b = []);
        b.push(q, (x - tx * 256) * SCALE, (y - ty * 256) * SCALE);
      }
    }
  }
  const out = new Map();
  for (const [key, b] of bins) {
    const ga = new Float32Array(PX * PX * 4);
    for (let i = 0; i < b.length; i += 3) {
      const q = b[i], cx = b[i + 1], cy = b[i + 2], r = dotRadius(q.mag) * SCALE, edge = HIST_STYLE.EDGE_PX * SCALE;
      const rgb = dotColor(q.mag), R = r + edge;
      for (let py = Math.max(0, Math.floor(cy - R - 1)); py <= Math.min(PX - 1, Math.ceil(cy + R)); py++) {
        for (let px = Math.max(0, Math.floor(cx - R - 1)); px <= Math.min(PX - 1, Math.ceil(cx + R)); px++) {
          const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
          // as the browser draws it (history-layer.js): fill the disc of radius r, then stroke its edge (r +- edge) on top
          const outer = Math.max(0, Math.min(1, R + 0.5 - d));
          if (!outer) continue;
          const fill = Math.max(0, Math.min(1, r + 0.5 - d)), ring = outer - Math.max(0, Math.min(1, r - edge + 0.5 - d));
          const k = (py * PX + px) * 4;
          if (fill) over(ga, k, rgb, fill * HIST_STYLE.FILL_ALPHA);
          if (ring > 0) over(ga, k, rgb, ring * HIST_STYLE.EDGE_ALPHA);
        }
      }
    }
    out.set(key, png(ga));
  }
  return out;
}
