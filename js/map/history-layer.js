// The map's "Historical" view: every USGS earthquake of M4+ since 1900, underneath the live quakes.
// The files are built by tools/build-history.mjs and served from Cloudflare R2 (CONFIG.apis.history). Nothing is loaded
// until the view is turned on.
//   zoomed out (below zoom 5)  pre-drawn tiles: a few images instead of half a million dots, light on phones
//   zoomed in (5 and closer)   real dots drawn here from one small file per map area, loaded only for what is in view
//   this year                  drawn here at every zoom from one small daily file (the tiles stop at 1 January)
//   shading                    where the past 10 years of independent M5+ quakes run well above that area's own normal
// Every file except manifest.json has a name that changes with its contents, so the browser keeps it for good.
import { CONFIG } from '../config.js';
import { escapeHtml } from '../util.js';
import { decodeQuakes, HIST_STYLE, dotRadius, depthGrey, mercPx } from '../analysis/history-codec.js';

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const LIVE_HOURS = 24;          // the live layer already shows the last day; history stops there so nothing is drawn twice
const TREND_COLOR = '34,197,94';
const BANDS = ['shallow (0-70 km)', 'intermediate (70-300 km)', 'deep (300 km and more)'];
const DAY = 86400e3;

async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf[0] !== 0x1f || buf[1] !== 0x8b) return buf;   // already unpacked on the way (Content-Encoding)
  if (typeof DecompressionStream !== 'function') throw new Error('this browser cannot unpack the files');
  return new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// The quakes of one file, with what the drawing needs
function prepare(d) {
  const order = Array.from({ length: d.n }, (_, i) => i).sort((a, b) => d.mag[a] - d.mag[b]);   // small first, big on top
  return { ...d, order };
}

export class HistoryLayer {
  constructor(seismicMap) {
    this.sm = seismicMap;
    this.map = seismicMap.map;
    this.base = CONFIG.apis.history;
    this.on = false;
    this.regions = new Map();   // "x_y" -> Promise of prepared quakes
    this.map.createPane('history').style.zIndex = 320;   // above the base map, under the day/night shading and every live layer
    this.map.getPane('history').style.pointerEvents = 'none';
    this.map.on('click', (e) => this.click(e));
  }

  // Turn on: load the index, this year's quakes and the trend, then show the layers. Resolves to an error text or null.
  async enable() {
    this.on = true;
    try {
      if (!this.manifest) {
        const r = await fetch(this.base + 'manifest.json', { cache: 'no-cache' });
        if (!r.ok) throw new Error(`index ${r.status}`);
        this.manifest = await r.json();
        const day = this.base + 'daily/' + this.manifest.day + '/';
        const [cur, trend] = await Promise.all([fetchBytes(day + 'current.bin.gz'), fetchBytes(day + 'trend.json.gz')]);
        this.current = prepare(decodeQuakes(cur));
        this.trend = JSON.parse(new TextDecoder().decode(trend));
        this.summary = new Map(this.trend.summary.map(s => [this.summaryKey(s[0], s[1]), s]));
        this.buildLayers();
      }
      if (!this.on) return null;
      this.layers.forEach(l => l.addTo(this.map));
      return null;
    } catch (e) {
      this.on = false;
      console.warn('Historical view:', e);
      return "The historical earthquakes couldn't be loaded right now.";
    }
  }

  disable() {
    this.on = false;
    (this.layers || []).forEach(l => l.remove());
  }

  buildLayers() {
    const m = this.manifest, self = this;
    const tiles = new Map(Object.entries(m.tiles).map(([z, keys]) => [+z, new Set(keys)]));
    const ImageTiles = L.TileLayer.extend({
      getTileUrl(c) { return tiles.get(c.z)?.has(`${c.x}/${c.y}`) ? `${self.base}${m.ver}/tiles/${c.z}/${c.x}/${c.y}.png` : BLANK; }
    });
    const images = new ImageTiles('', { pane: 'history', zIndex: 2, maxNativeZoom: m.tileZooms, maxZoom: m.regionZoom - 0.001, minZoom: 0, opacity: 1, keepBuffer: 1 });
    const Canvas = L.GridLayer.extend({
      createTile(c, done) {
        const t = document.createElement('canvas'), ratio = window.devicePixelRatio || 1, size = this.getTileSize();
        t.width = size.x * ratio; t.height = size.y * ratio;
        this.options.draw(t, c, ratio).then(() => done(null, t), (e) => done(e, t));
        return t;
      }
    });
    const shading = new Canvas({ pane: 'history', zIndex: 1, draw: (t, c, r) => this.drawTrend(t, c, r) });
    const dots = new Canvas({ pane: 'history', zIndex: 3, draw: (t, c, r) => this.drawDots(t, c, r) });
    this.layers = [shading, images, dots];
  }

  // --- drawing ---
  // quakes from one prepared file that land on tile c (at its zoom), drawn smallest first
  paint(ctx, d, c, now) {
    const n = 2 ** c.z, world = 256 * n, x0 = c.x * 256, y0 = c.y * 256, cut = now - LIVE_HOURS * 3600e3;
    for (const i of d.order) {
      if (d.time[i] >= cut) continue;
      const r = dotRadius(d.mag[i]);
      let [x, y] = mercPx(d.lat[i], d.lon[i], c.z);
      y -= y0; if (y < -r - 2 || y > 258 + r) continue;
      x -= x0; x -= world * Math.round((x - 128) / world);   // the copy of the world nearest this tile
      if (x < -r - 2 || x > 258 + r) continue;
      const g = depthGrey(d.depth[i]);
      ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = `rgba(${g},${g},${g},${HIST_STYLE.FILL_ALPHA})`; ctx.fill();
      ctx.lineWidth = 2 * HIST_STYLE.EDGE_PX; ctx.strokeStyle = `rgba(${HIST_STYLE.EDGE},${HIST_STYLE.EDGE},${HIST_STYLE.EDGE},${HIST_STYLE.EDGE_ALPHA})`; ctx.stroke();
    }
  }

  // the zoom-5 areas a tile and a margin around it touch (only those that exist)
  regionKeysFor(c, marginPx = 18) {
    const m = this.manifest, k = 2 ** (c.z - m.regionZoom), n = 2 ** m.regionZoom, keys = [];
    const ax = Math.floor((c.x * 256 - marginPx) / 256 / k), bx = Math.floor(((c.x + 1) * 256 + marginPx) / 256 / k);
    const ay = Math.max(0, Math.floor((c.y * 256 - marginPx) / 256 / k)), by = Math.min(n - 1, Math.floor(((c.y + 1) * 256 + marginPx) / 256 / k));
    for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) {
      const key = `${((x % n) + n) % n}_${y}`;
      if (m.regions[key]) keys.push(key);
    }
    return keys;
  }
  region(key) {
    let p = this.regions.get(key);
    if (!p) {
      p = fetchBytes(`${this.base}${this.manifest.ver}/regions/${key}.bin.gz`).then(b => prepare(decodeQuakes(b)));
      p.catch(() => this.regions.delete(key));   // try again next time
      this.regions.set(key, p);
    }
    return p;
  }

  async drawDots(t, c, ratio) {
    const files = c.z >= this.manifest.regionZoom ? await Promise.all(this.regionKeysFor(c).map(k => this.region(k))) : [];
    const ctx = t.getContext('2d'); ctx.scale(ratio, ratio);
    const now = Date.now();
    for (const d of files) this.paint(ctx, d, c, now);
    this.paint(ctx, this.current, c, now);
  }

  async drawTrend(t, c, ratio) {
    const ctx = t.getContext('2d'); ctx.scale(ratio, ratio);
    const n = 2 ** c.z, world = 256 * n, x0 = c.x * 256, y0 = c.y * 256;
    for (const [lat, lon, , count, normal] of this.trend.cells) {
      let [xa, ya] = mercPx(lat + 0.5, lon - 0.5, c.z), [xb, yb] = mercPx(lat - 0.5, lon + 0.5, c.z);
      const shift = world * Math.round(((xa + xb) / 2 - x0 - 128) / world);
      xa -= x0 + shift; xb -= x0 + shift; ya -= y0; yb -= y0;
      if (xb < 0 || xa > 256 || yb < 0 || ya > 256) continue;
      const a = Math.min(0.5, 0.12 + 0.1 * Math.log2(count / Math.max(normal, 0.05)));
      ctx.fillStyle = `rgba(${TREND_COLOR},${a.toFixed(3)})`;
      ctx.fillRect(xa, ya, xb - xa, yb - ya);
    }
  }

  // --- clicks ---
  summaryKey(lat, lon) {
    const S = this.trend?.settings?.SUMMARY_CELL || 2;
    return Math.floor((lat + 90) / S) * 1000 + Math.floor((((lon + 180) % 360) + 360) % 360 / S);
  }

  trendAt(lat, lon) {
    const lo = ((lon + 180) % 360 + 360) % 360 - 180;
    return this.trend.cells.filter(([la, ln]) => Math.abs(la - lat) <= 0.5 && Math.abs(((ln - lo + 540) % 360) - 180) <= 0.5);
  }

  async click(e) {
    if (!this.on || !this.manifest || this.sm.tools?.rulerOn) return;
    if (e.originalEvent?.target?.closest?.('.leaflet-interactive, .leaflet-popup')) return;   // a live quake, volcano, etc.
    const { lat } = e.latlng, lon = ((e.latlng.lng + 180) % 360 + 360) % 360 - 180;
    const z = this.map.getZoom();
    let hit = null;
    if (z >= this.manifest.regionZoom) hit = await this.nearest(e.latlng);
    const trend = this.trendAt(lat, lon), sum = this.summary.get(this.summaryKey(lat, lon));
    if (!hit && !trend.length && !sum) return;
    const parts = [];
    if (hit) parts.push(this.quakeHtml(hit));
    if (trend.length) parts.push(trend.map(([, , band, count, normal]) =>
      `<div class="hist-trend"><strong>Busier than its normal</strong> (${BANDS[band]}): ${count.toFixed(1)} independent M5+ quakes within about 150 km in the past 10 years, against a normal of ${normal.toFixed(1)} for 10 years (${(count / Math.max(normal, 0.05)).toFixed(1)}&times;). Aftershocks aren't counted. Not a forecast.</div>`).join(''));
    if (sum && !hit) parts.push(`<div class="hist-sum">Around here (a ${this.trend.settings.SUMMARY_CELL}&deg; square) since 1900: ${sum[2].toLocaleString()} quakes M4+, ${sum[3].toLocaleString()} of them M5+. Biggest: M${sum[4].toFixed(1)} in ${sum[5]}.${z < this.manifest.regionZoom ? ' Zoom in to pick out a single quake.' : ''}</div>`);
    const pop = L.popup({ maxWidth: 320, className: 'quake-popup hist-popup' }).setLatLng(e.latlng)
      .setContent(`<div class="hist-card"><div class="hist-card-title">Historical (USGS, M4+ since 1900)</div>${parts.join('')}</div>`).openOn(this.map);
    if (hit) this.lookUp(hit, pop);
  }

  // the dot under the click (zoomed in), from the area files already drawn and this year's file
  async nearest(latlng) {
    const z = this.map.getZoom(), p = this.map.project(latlng, z), world = 256 * 2 ** z, cut = Date.now() - LIVE_HOURS * 3600e3;
    const lon = ((latlng.lng + 180) % 360 + 360) % 360 - 180;
    const c = { z: Math.round(z), x: Math.floor(mercPx(latlng.lat, lon, Math.round(z))[0] / 256), y: Math.floor(mercPx(latlng.lat, lon, Math.round(z))[1] / 256) };
    const files = (await Promise.all(this.regionKeysFor(c, 20).map(k => this.region(k)))).concat([this.current]);
    let best = null, bestD = Infinity;
    for (const d of files) for (let i = 0; i < d.n; i++) {
      if (d.time[i] >= cut) continue;
      const q = this.map.project([d.lat[i], d.lon[i]], z);
      let dx = q.x - p.x; dx -= world * Math.round(dx / world);
      const dist = Math.hypot(dx, q.y - p.y), r = dotRadius(d.mag[i]) + 3;
      if (dist <= r && (dist < bestD - 2 || (dist < bestD + 2 && d.mag[i] > best.mag))) { bestD = dist; best = { time: d.time[i], lat: d.lat[i], lon: d.lon[i], depth: d.depth[i], mag: d.mag[i] }; }
    }
    return best;
  }

  quakeHtml(q) {
    const when = new Date(q.time).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    return `<div class="hist-quake"><strong>M${q.mag.toFixed(1)}</strong> &middot; ${when}<br>Depth ${q.depth.toFixed(0)} km &middot; ${q.lat.toFixed(2)}, ${q.lon.toFixed(2)}<div class="hist-usgs">Looking it up at USGS&hellip;</div></div>`;
  }

  // the files don't carry event ids; ask USGS for the quake at that time to name it and link to its page
  async lookUp(q, pop) {
    const set = (html) => { const el = pop.getElement()?.querySelector('.hist-usgs'); if (el) el.innerHTML = html; };
    try {
      const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
      const url = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${iso(q.time - 2000)}&endtime=${iso(q.time + 2000)}&minmagnitude=${Math.max(0, q.mag - 0.3).toFixed(1)}&limit=10`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status);
      const f = (await r.json()).features.sort((a, b) =>
        Math.hypot(a.geometry.coordinates[1] - q.lat, a.geometry.coordinates[0] - q.lon) - Math.hypot(b.geometry.coordinates[1] - q.lat, b.geometry.coordinates[0] - q.lon))[0];
      if (!f) throw new Error('not found');
      set(`${escapeHtml(f.properties.place || '')}<br><a href="${escapeHtml(f.properties.url)}" target="_blank" rel="noopener">Open at USGS &rarr;</a>`);
    } catch {
      set('<span class="hist-muted">USGS lookup unavailable right now.</span>');
    }
  }
}
