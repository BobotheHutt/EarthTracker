// The map's History and Research views: every USGS earthquake of M4+ since 1900, shown instead of the live quakes (js/ui/map-mode.js).
// The files are built by tools/build-history.mjs and served from Cloudflare R2 (CONFIG.apis.history). Nothing is loaded
// until the view is turned on.
//   zoomed out (below zoom 5)  pre-drawn tiles: a few images instead of half a million dots, light on phones
//   zoomed in (5 and closer)   real dots drawn here from one small file per map area, loaded only for what is in view
//   this year                  drawn here at every zoom from one small daily file (the tiles stop at 1 January)
//   heat map (the Heat button) where quakes are densest, as the live one: half-degree cells from a small daily file when
//                              zoomed out, the quakes themselves from the area files from zoom 5
//   building up (Research)     the past 10 years of independent M5+ quakes against each place's own normal, coloured by
//                              how unlikely that is by chance (computeTrend in history.js)
// The same switches as live work here: the dots follow the "USGS Quake Markers" switch, and while this view is on, the
// Heat button shows this heat map instead of the live one.
// Every file except manifest.json has a name that changes with its contents, so the browser keeps it for good.
import { CONFIG } from '../config.js';
import { escapeHtml, depthText } from '../util.js';
import { decodeQuakes, decodeHeat, heatWeight, HIST_STYLE, dotRadius, dotColor, mercPx } from '../analysis/history-codec.js';
import { poissonTail } from '../analysis/history.js';
import { wrapLon } from './wrap.js';

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const BANDS = ['shallow (0-70 km)', 'intermediate (70-300 km)', 'deep (300 km and more)'];
const DAY = 86400e3;
// "Building up": a place's score (-log10 of the chance of its past 10 years, given its normal) from FROM (1 in 100: faint
// blue) to TO (1 in a million: red). Blob size in pixels, never smaller than RADIUS, and grown when zoomed in so each
// 1-degree place stays about its own size.
const HEAT = { FROM: 2, TO: 6, RADIUS: 14, BLUR: 16 };
// The Heat button's map of where quakes are densest: blob size (px), the faintest a single quake shows, how much the
// busiest places are held back (a square root: a hundred times the quakes glows ten times as bright), and how bright the
// busiest are: the value at share TOP of the busy spots on the map, times SCALE (blobs overlap, so a spot's colour adds
// up its neighbours too). Tuned by eye on the real catalogue from the world down to a single fault.
const DENSE = { RADIUS: 14, BLUR: 16, MIN_OPACITY: 0.05, POWER: 0.5, TOP: 0.98, SCALE: 1.4 };
const GRADIENT = { 0.2: '#2c7bb6', 0.4: '#abd9e9', 0.6: '#ffffbf', 0.8: '#fdae61', 1.0: '#d7191c' };   // the live heat map's colours (js/map/map-core.js)
const scoreOf = (count, normal) => -Math.log10(Math.max(1e-300, poissonTail(Math.floor(count), normal)));
const chanceText = (s) => (s >= 6 ? 'less than 1 in a million' : `about 1 in ${Number((10 ** s).toPrecision(1)).toLocaleString()}`);

export async function fetchBytes(url) {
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
    this.minMag = 4;            // the History pills (M4+ to M7+, js/ui/map-mode.js)
    this.regions = new Map();   // "x_y" -> Promise of prepared quakes
    this.map.createPane('history').style.zIndex = 320;   // above the base map, under the day/night shading and the other layers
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
      this.attach(true);
      return null;
    } catch (e) {
      this.on = false;
      console.warn('Historical view:', e);
      return "The historical earthquakes couldn't be loaded right now.";
    }
  }

  disable() {
    this.on = false;
    if (this.layers) this.attach(false);
  }

  // Show and hide with the same switches as the live view. The dots follow the "USGS Quake Markers" switch: they are
  // shown while its layer group is on the map, but kept out of the group itself, because the live view empties that
  // group each time it redraws its quakes. The heat map goes into the Heat button's group in place of the live one
  // (nothing empties that group).
  attach(on) {
    const g = this.sm.layers;
    if (!this.followMarkers) {
      this.followMarkers = (e) => { if (e.layer === g.quakes && this.on) this.syncMarkers(); };
      this.map.on('layeradd layerremove', this.followMarkers);
    }
    this.syncMarkers();
    this.setBuildingUp(!!this.buildingOn);
    if (this.heat) {
      if (this.sm.heatLayer) { if (on) g.heat.removeLayer(this.sm.heatLayer); else g.heat.addLayer(this.sm.heatLayer); }
      if (on && !this.research) g.heat.addLayer(this.heat); else g.heat.removeLayer(this.heat);
    }
  }
  // Research shows its view on its own: the half a million dots would bury it, and the Heat button is hidden there
  // (css/map-controls.css) so two heat maps never overlap.
  setResearch(on) {
    if (this.research === on) return;
    this.research = on;
    if (!this.layers) return;
    this.syncMarkers();
    const g = this.sm.layers.heat;
    if (this.heat && this.on) { if (on) g.removeLayer(this.heat); else g.addLayer(this.heat); }
  }
  syncMarkers() {
    const show = this.on && !this.research && this.map.hasLayer(this.sm.layers.quakes);
    // the pre-drawn tiles hold every M4+ quake, so above M4 the zoomed-out view is drawn here instead (drawDots)
    for (const l of this.layers) { if (show && (l !== this.images || this.minMag <= 4)) l.addTo(this.map); else l.remove(); }
  }

  // Show only quakes of this size and up (the History pills). Zoomed out, M5+ comes from the time-lapse's M5+ file
  // (<ver>/replay-m5.bin.gz, about 0.8 MB, loaded the first time): 105,000 quakes, drawn quickly enough in the page.
  setMinMag(m) {
    if (m === this.minMag) return;
    this.minMag = m;
    if (!this.layers) return;
    this.syncMarkers();
    // (not dots.redraw(): Leaflet's redraw keeps a fractional map zoom as the tile zoom, and the tiles then don't line
    // up with the world; adding the layer again rounds it as usual)
    if (this.map.hasLayer(this.dots)) { this.dots.remove(); this.dots.addTo(this.map); }
  }
  bigOnes() {
    if (!this.big) {
      this.big = fetchBytes(`${this.base}${this.manifest.ver}/${this.manifest.replay || 'replay-m5.bin.gz'}`).then(b => prepare(decodeQuakes(b)));
      this.big.catch(() => { this.big = null; });
    }
    return this.big;
  }

  // Turn the "Building up" research view on or off (js/ui/map-mode.js).
  setBuildingUp(on) {
    this.buildingOn = on;
    if (!this.building) return;
    if (on && this.on) this.building.addTo(this.map); else this.building.remove();
  }

  // --- heat maps ---
  // leaflet.heat puts its canvas in the overlay pane, above this view's own layer; this moves it into that layer, under
  // the dots, and takes it out from there again
  heatClass() {
    return L.HeatLayer.extend({
      onAdd(map) {
        L.HeatLayer.prototype.onAdd.call(this, map);
        map.getPane('history').appendChild(this._canvas);
        this._canvas.style.zIndex = 0; this._canvas.style.pointerEvents = 'none';
      },
      onRemove(map) {
        this._canvas.remove();
        map.off('moveend', this._reset, this);
        if (map.options.zoomAnimation) map.off('zoomanim', this._animateZoom, this);
      }
    });
  }

  // The Heat button: where quakes are densest (only fetched once the button is on in this view)
  makeHeat() {
    if (typeof L.heatLayer !== 'function' || !this.manifest.heat) return null;
    const Heat = this.heatClass();
    const heat = new Heat([], { radius: DENSE.RADIUS, blur: DENSE.BLUR, minOpacity: DENSE.MIN_OPACITY, gradient: GRADIENT });
    heat.on('add', () => { this.heatKey = null; this.updateHeat(); });
    this.map.on('moveend', () => { if (this.map.hasLayer(heat)) this.updateHeat(); });
    return heat;
  }

  // What the heat map is drawn from: zoomed out, the half-degree file (one small download for the whole world); zoomed
  // in (zoom 5 and closer, where half a degree would show as squares), the quakes themselves from the area files in view.
  async updateHeat() {
    const z = this.map.getZoom(), near = z >= this.manifest.regionZoom;
    const keys = near ? this.viewRegions() : [];
    const key = near ? keys.join() : 'world';
    if (key !== this.heatKey) {
      this.heatKey = key;
      let pts;
      try {
        if (!near) {
          if (!this.heatWorld) {
            this.heatWorld = fetchBytes(`${this.base}daily/${this.manifest.day}/heat.bin.gz`).then(decodeHeat).then(h =>
              Array.from({ length: h.n }, (_, i) => [h.lat[i], h.lon[i], h.weight[i] ** DENSE.POWER]));
            this.heatWorld.catch(() => { this.heatWorld = null; });
          }
          pts = await this.heatWorld;
        } else {
          pts = [];
          for (const d of (await Promise.all(keys.map(k => this.region(k)))).concat([this.current]))
            for (let i = 0; i < d.n; i++) pts.push([d.lat[i], d.lon[i], heatWeight(d.mag[i]) ** DENSE.POWER]);
        }
      } catch (e) { console.warn('Historical heat map:', e); this.heatKey = null; return; }
      if (this.heatKey !== key) return;   // the view moved on while loading
      this.heatPoints = pts;
    }
    if (this.heatPoints && this.map.hasLayer(this.heat)) this.drawHeat();
  }

  // the zoom-5 areas in view (and a little around it)
  viewRegions() {
    const b = this.map.getBounds().pad(0.2), n = 2 ** this.manifest.regionZoom, keys = new Set();
    const [x0, y0] = mercPx(Math.min(85, b.getNorth()), b.getWest(), this.manifest.regionZoom);
    const [x1, y1] = mercPx(Math.max(-85, b.getSouth()), b.getEast(), this.manifest.regionZoom);
    for (let x = Math.floor(x0 / 256); x <= Math.floor(x1 / 256) && x - Math.floor(x0 / 256) < n; x++)
      for (let y = Math.max(0, Math.floor(y0 / 256)); y <= Math.min(n - 1, Math.floor(y1 / 256)); y++) {
        const k = `${((x % n) + n) % n}_${y}`;
        if (this.manifest.regions[k]) keys.add(k);
      }
    return [...keys].sort();
  }

  // Draw at the copy of each longitude nearest the middle of the view (as the live layers, js/map/wrap.js), and scale the
  // colours to what is on the map at this zoom: the busiest few percent of places are red, so the map reads the same
  // whether it shows the world or one fault.
  drawHeat() {
    const z = this.map.getZoom(), c = this.map.getCenter().lng, cell = (DENSE.RADIUS + DENSE.BLUR) / 2;
    const bins = new Map();
    const pts = this.heatPoints.map(([la, lo, w]) => {
      const p = [la, wrapLon(lo, c), w], [x, y] = mercPx(la, p[1], z), k = Math.floor(x / cell) * 1e6 + Math.floor(y / cell);
      bins.set(k, (bins.get(k) || 0) + w);
      return p;
    });
    const sums = [...bins.values()].sort((a, b) => a - b);
    const max = sums.length ? Math.max(1e-6, DENSE.SCALE * sums[Math.min(sums.length - 1, Math.floor(sums.length * DENSE.TOP))]) : 1;
    this.heat._latlngs = pts;
    this.heat.setOptions({ maxZoom: z, max });   // maxZoom = this zoom: leaflet.heat then adds points up as they are
  }

  // Research: where quakes are building up
  makeBuilding() {
    if (typeof L.heatLayer !== 'function') return null;
    const Heat = this.heatClass();
    const layer = new Heat([], { radius: HEAT.RADIUS, blur: HEAT.BLUR, max: 1, minOpacity: 0.05, gradient: GRADIENT });
    // one place per 1-degree cell: the highest score of its depth bands, from FROM up
    const best = new Map();
    for (const [lat, lon, , count, normal] of this.trend.cells) {
      const s = scoreOf(count, normal), k = lat + ',' + lon;
      if (s >= HEAT.FROM && !(best.get(k)?.[2] >= s)) best.set(k, [lat, lon, s]);
    }
    this.buildingPlaces = [...best.values()].map(([lat, lon, s]) => [lat, lon, Math.min(1, 0.2 + 0.8 * (s - HEAT.FROM) / (HEAT.TO - HEAT.FROM))]);
    layer.on('add', () => this.drawBuilding());
    this.map.on('moveend', () => { if (this.map.hasLayer(layer)) this.drawBuilding(); });
    return layer;
  }

  // Draw each place at the copy of its longitude nearest the middle of the view (as the live layers, js/map/wrap.js).
  // leaflet.heat adds up the places that fall in one spot; here a spot shows its highest score instead, so a cluster of
  // mildly busy places doesn't add up to red: red always means one place scored that high.
  drawBuilding() {
    const z = this.map.getZoom(), c = this.map.getCenter().lng;
    const pxPerDeg = 256 * 2 ** z / 360, radius = Math.max(HEAT.RADIUS, Math.round(pxPerDeg * 0.6)), blur = Math.round(radius * HEAT.BLUR / HEAT.RADIUS);
    const cell = (radius + blur) / 2, spots = new Map();
    for (const [lat, lon, v] of this.buildingPlaces) {
      const lo = wrapLon(lon, c), [x, y] = mercPx(lat, lo, z), k = Math.floor(x / cell) * 1e6 + Math.floor(y / cell);
      if (!(spots.get(k)?.[2] >= v)) spots.set(k, [lat, lo, v]);
    }
    this.building._latlngs = [...spots.values()];
    this.building.setOptions({ radius, blur, maxZoom: z });   // maxZoom = this zoom: leaflet.heat then takes each value as it is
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
    const dots = new Canvas({ pane: 'history', zIndex: 3, draw: (t, c, r) => this.drawDots(t, c, r) });
    this.layers = [images, dots];
    this.images = images; this.dots = dots;
    this.heat = this.makeHeat();
    this.building = this.makeBuilding();
  }

  // --- drawing ---
  // quakes from one prepared file that land on tile c (at its zoom), drawn smallest first
  paint(ctx, d, c) {
    const n = 2 ** c.z, world = 256 * n, x0 = c.x * 256, y0 = c.y * 256;
    if (!d.mx) {   // map positions at zoom 0, worked out once per file
      d.mx = new Float32Array(d.n); d.my = new Float32Array(d.n);
      for (let i = 0; i < d.n; i++) [d.mx[i], d.my[i]] = mercPx(d.lat[i], d.lon[i], 0);
    }
    // order is smallest first: skip the quakes under the chosen size
    let lo = 0, hi = d.order.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (d.mag[d.order[m]] < this.minMag - 1e-6) lo = m + 1; else hi = m; }
    for (let k = lo; k < d.order.length; k++) {
      const i = d.order[k], r = dotRadius(d.mag[i]);
      let x = d.mx[i] * n, y = d.my[i] * n;
      y -= y0; if (y < -r - 2 || y > 258 + r) continue;
      x -= x0; x -= world * Math.round((x - 128) / world);   // the copy of the world nearest this tile
      if (x < -r - 2 || x > 258 + r) continue;
      const [cr, cg, cb] = dotColor(d.mag[i]);
      ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = `rgba(${cr},${cg},${cb},${HIST_STYLE.FILL_ALPHA})`; ctx.fill();
      ctx.lineWidth = 2 * HIST_STYLE.EDGE_PX; ctx.strokeStyle = `rgba(${cr},${cg},${cb},${HIST_STYLE.EDGE_ALPHA})`; ctx.stroke();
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
    const files = c.z >= this.manifest.regionZoom ? await Promise.all(this.regionKeysFor(c).map(k => this.region(k)))
      : this.minMag > 4 ? [await this.bigOnes()] : [];
    const ctx = t.getContext('2d'); ctx.scale(ratio, ratio);
    for (const d of files) this.paint(ctx, d, c);
    this.paint(ctx, this.current, c);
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
    if (!this.on || !this.manifest || this.sm.tools?.rulerOn || this.clicksTaken) return;   // clicksTaken: a Research view (cross-section, b-value) uses the clicks itself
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
      `<div class="hist-trend"><strong>Building up</strong> (${BANDS[band]} quakes): ${count.toFixed(1)} M5+ quakes within about 150 km in the past 10 years, ${normal < 0.1 ? 'where 10 years normally bring close to none' : `where 10 years normally bring ${normal.toFixed(1)}`}. The chance of that many by luck: ${chanceText(scoreOf(count, normal))}. Aftershocks aren't counted, only quakes that started something. Places like this have gone on to get more quakes than normal, but it isn't a forecast.</div>`).join(''));
    if (sum && !hit) parts.push(`<div class="hist-sum">Around here (a ${this.trend.settings.SUMMARY_CELL}&deg; square) since 1900: ${sum[2].toLocaleString()} quakes M4+, ${sum[3].toLocaleString()} of them M5+. Biggest: M${sum[4].toFixed(1)} in ${sum[5]}.${z < this.manifest.regionZoom ? ' Zoom in to pick out a single quake.' : ''}</div>`);
    const pop = L.popup({ maxWidth: 320, className: 'quake-popup hist-popup' }).setLatLng(e.latlng)
      .setContent(`<div class="hist-card"><div class="hist-card-title">Historical (USGS, M4+ since 1900)</div>${parts.join('')}</div>`).openOn(this.map);
    if (hit) this.lookUp(hit, pop);
  }

  // the dot under the click (zoomed in), from the area files already drawn and this year's file
  async nearest(latlng) {
    const z = this.map.getZoom(), p = this.map.project(latlng, z), world = 256 * 2 ** z;
    const lon = ((latlng.lng + 180) % 360 + 360) % 360 - 180;
    const c = { z: Math.round(z), x: Math.floor(mercPx(latlng.lat, lon, Math.round(z))[0] / 256), y: Math.floor(mercPx(latlng.lat, lon, Math.round(z))[1] / 256) };
    const files = (await Promise.all(this.regionKeysFor(c, 20).map(k => this.region(k)))).concat([this.current]);
    let best = null, bestD = Infinity;
    for (const d of files) for (let i = 0; i < d.n; i++) {
      const q = this.map.project([d.lat[i], d.lon[i]], z);
      let dx = q.x - p.x; dx -= world * Math.round(dx / world);
      if (d.mag[i] < this.minMag - 1e-6) continue;
      const dist = Math.hypot(dx, q.y - p.y), r = dotRadius(d.mag[i]) + 3;
      if (dist <= r && (dist < bestD - 2 || (dist < bestD + 2 && d.mag[i] > best.mag))) { bestD = dist; best = { time: d.time[i], lat: d.lat[i], lon: d.lon[i], depth: d.depth[i], mag: d.mag[i] }; }
    }
    return best;
  }

  quakeHtml(q) {
    const when = new Date(q.time).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    // exactly 10 km is usually a stand-in, as on the live card (js/info/quake-card.js)
    const depth = depthText(q.depth, 0) + (q.depth === 10 ? " (often a stand-in when the depth isn't known)" : '');
    return `<div class="hist-quake"><strong>M${q.mag.toFixed(1)}</strong> &middot; ${when}<br>Depth ${depth} &middot; ${q.lat.toFixed(2)}, ${q.lon.toFixed(2)}<div class="hist-usgs">Looking it up at USGS&hellip;</div></div>`;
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
