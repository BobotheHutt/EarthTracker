// Research view "Time-lapse": the historical record replayed on the map from 1900 to today. Each quake appears when it
// happened, with a brief ring, and fades away; a slider, play/pause and speed choose the moment. Facts only: it claims
// nothing, it just lets you watch.
// Data (from js/map/history-layer.js's files, loaded only when the view is first played): M5+ from a small file made for
// it (<ver>/replay-m5.bin.gz, about 0.8 MB), or M4+ from the whole catalogue (<ver>/all.bin.gz, about 4 MB), plus this
// year's quakes from the daily file. Drawn on one canvas the size of the map, redrawn each frame from the quakes inside
// the fading window only (found by binary search: the files are in time order), so even M4+ stays smooth.
import { decodeQuakes, dotRadius, dotColor, colorIndex, mercPx } from '../analysis/history-codec.js';

const YEAR = 365.25 * 86400e3;
const START = Date.UTC(1900, 0, 1);
const COLOR_MAG = [4, 5, 6, 7];   // a magnitude for each of the four colours
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

async function gunzip(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf[0] !== 0x1f || buf[1] !== 0x8b) return buf;
  return new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// a full-map canvas in the historical layer's pane, kept in place as the map moves
export const CanvasLayer = L.Layer.extend({
  initialize(draw, cls = 'tl-canvas') { this.drawFn = draw; this.cls = cls; },   // also used by the b-value map
  onAdd(map) {
    this.c = L.DomUtil.create('canvas', this.cls);
    this.c.style.position = 'absolute'; this.c.style.zIndex = 4; this.c.style.pointerEvents = 'none';
    map.getPane('history').appendChild(this.c);
    map.on('moveend zoomend resize viewreset', this.reset, this);
    map.on('zoomstart', this.hide, this);
    this.reset();
  },
  onRemove(map) {
    this.c.remove();
    map.off('moveend zoomend resize viewreset', this.reset, this);
    map.off('zoomstart', this.hide, this);
  },
  hide() { this.c.style.display = 'none'; },
  reset() {
    const map = this._map, size = map.getSize(), r = window.devicePixelRatio || 1;
    this.c.width = size.x * r; this.c.height = size.y * r;
    this.c.style.width = size.x + 'px'; this.c.style.height = size.y + 'px';
    L.DomUtil.setPosition(this.c, map.containerPointToLayerPoint([0, 0]));
    this.c.style.display = '';
    this.drawFn();
  }
});

export class Timelapse {
  // history: the HistoryLayer (its manifest, base URL and this year's quakes); ui: the panel's elements
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.layer = new CanvasLayer(() => this.draw());
    this.data = {};            // min magnitude -> Promise of { n, time, lat, lon, mag }
    this.minMag = 5;
    this.speed = 2;            // years per second
    this.t = START;
    this.playing = false;
    this.shown = false;
    ui.play.addEventListener('click', () => (this.playing ? this.pause() : this.play()));
    ui.slider.addEventListener('input', () => { this.pause(); this.t = this.fromSlider(); this.draw(); this.label(); });
    ui.speed.addEventListener('change', () => { this.speed = +ui.speed.value; this.draw(); this.label(); });
    ui.mag.addEventListener('change', () => { this.minMag = +ui.mag.value; this.load(); });
  }

  end() { return Date.now(); }
  fromSlider() { return START + (+this.ui.slider.value / 1000) * (this.end() - START); }

  // how long a quake stays on the map (it fades over this): about one and a half seconds of playing, from a month to 3
  // years (1 year for M4+, about 13 000 quakes a year lately: longer just smears into one colour)
  trail() { return Math.min((this.minMag >= 5 ? 3 : 1) * YEAR, Math.max(YEAR / 12, this.speed * 1.5 * YEAR)); }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    if (on) { this.layer.addTo(this.map); this.load(); }
    else { this.pause(); this.layer.remove(); }
  }

  async load() {
    const m = this.minMag, man = this.h.manifest;
    if (!this.data[m]) {
      const file = m >= 5 && man.replay ? man.replay : 'all.bin.gz';
      this.ui.status.textContent = m >= 5 && man.replay ? 'Loading the M5+ quakes (about 0.8 MB)…' : 'Loading every M4+ quake (about 4 MB)…';
      this.data[m] = gunzip(`${this.h.base}${man.ver}/${file}`).then((b) => {
        const d = decodeQuakes(b), cur = this.h.current, keep = [];
        for (let i = 0; i < d.n; i++) if (d.mag[i] >= m) keep.push(i);
        const curKeep = [];
        for (let i = 0; i < cur.n; i++) if (cur.mag[i] >= m) curKeep.push(i);
        const curSorted = curKeep.sort((a, b) => cur.time[a] - cur.time[b]);
        const n = keep.length + curSorted.length, out = { n, time: new Float64Array(n), lat: new Float32Array(n), lon: new Float32Array(n), mag: new Float32Array(n) };
        let k = 0;
        for (const i of keep) { out.time[k] = d.time[i]; out.lat[k] = d.lat[i]; out.lon[k] = d.lon[i]; out.mag[k] = d.mag[i]; k++; }
        for (const i of curSorted) { out.time[k] = cur.time[i]; out.lat[k] = cur.lat[i]; out.lon[k] = cur.lon[i]; out.mag[k] = cur.mag[i]; k++; }
        return out;
      });
      this.data[m].catch(() => { delete this.data[m]; });
    }
    try {
      const d = await this.data[m];
      if (m !== this.minMag) return;
      this.d = d;
      this.ui.status.textContent = '';
      this.draw(); this.label();
    } catch (e) {
      console.warn('Time-lapse:', e);
      this.ui.status.textContent = "The quakes for the time-lapse couldn't be loaded right now.";
    }
  }

  play() {
    if (this.t >= this.end() - 1000) this.t = START;   // at the end: start again from 1900
    this.playing = true; this.ui.play.textContent = '⏸'; this.ui.play.title = 'Pause';
    let last = performance.now();
    const step = (now) => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (this.d) this.t = Math.min(this.end(), this.t + dt * this.speed * YEAR);
      this.draw(); this.label();
      if (this.t >= this.end()) { this.pause(); return; }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  pause() {
    this.playing = false; cancelAnimationFrame(this.raf);
    this.ui.play.textContent = '▶'; this.ui.play.title = 'Play';
  }

  // first index with time >= t
  lower(t) { const a = this.d.time; let lo = 0, hi = this.d.n; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < t) lo = mid + 1; else hi = mid; } return lo; }

  label() {
    const dt = new Date(this.t);
    this.ui.date.textContent = this.speed >= 1 ? String(dt.getUTCFullYear()) : `${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
    if (!this.ui.slider.matches(':active')) this.ui.slider.value = String(Math.round((this.t - START) / (this.end() - START) * 1000));
    if (this.d) {
      const n = this.lower(this.t + 1) - this.lower(this.t - this.trail());
      this.ui.count.textContent = `${n.toLocaleString()} on the map`;
    }
  }

  draw() {
    const c = this.layer.c;
    if (!c || !this.layer._map) return;
    const ctx = c.getContext('2d'), r = window.devicePixelRatio || 1, map = this.map;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    if (!this.d) return;
    const z = map.getZoom(), size = map.getSize(), world = 256 * 2 ** z;
    const tl = map.containerPointToLayerPoint([0, 0]).add(map.getPixelOrigin());   // world pixel of the map's top-left corner
    const trail = this.trail(), flash = trail * 0.15, d = this.d;
    const a = this.lower(this.t - trail), b = this.lower(this.t + 1);
    const rings = b - a < 3000;   // the "just happened" rings only while the map isn't crowded
    // dots are batched by colour and by fade (8 steps), one fill per batch: tens of thousands stay smooth
    const STEPS = 8, batch = new Map(), ringList = [];
    for (let i = a; i < b; i++) {
      const age = this.t - d.time[i], rad = dotRadius(d.mag[i]);
      let [x, y] = mercPx(d.lat[i], d.lon[i], z);
      x -= tl.x; y -= tl.y;
      x -= world * Math.round((x - size.x / 2) / world);   // the copy of the world nearest the middle of the view
      if (x < -30 || y < -30 || x > size.x + 30 || y > size.y + 30) continue;
      const ci = colorIndex(d.mag[i]), step = Math.min(STEPS - 1, Math.floor((age / trail) * STEPS)), key = ci * STEPS + step;
      let l = batch.get(key); if (!l) batch.set(key, l = []);
      l.push(x, y, rad);
      if (rings && age < flash) ringList.push(x, y, rad, ci, age / flash);
    }
    // smaller colours first, older first, so the big and the new ones are on top
    const order = [...batch.keys()].sort((p, q) => Math.floor(p / STEPS) - Math.floor(q / STEPS) || (q % STEPS) - (p % STEPS));
    for (const key of order) {
      const l = batch.get(key);
      const [cr, cg, cb] = dotColor(COLOR_MAG[Math.floor(key / STEPS)]), fade = 1 - ((key % STEPS) + 0.5) / STEPS;
      ctx.beginPath();
      for (let k = 0; k < l.length; k += 3) { ctx.moveTo(l[k] + l[k + 2], l[k + 1]); ctx.arc(l[k], l[k + 1], l[k + 2], 0, 2 * Math.PI); }
      ctx.fillStyle = `rgba(${cr},${cg},${cb},${(0.7 * fade).toFixed(3)})`; ctx.fill();
    }
    ctx.lineWidth = 1.5;
    for (let k = 0; k < ringList.length; k += 5) {   // just happened: a ring that grows and fades
      const [cr, cg, cb] = dotColor(COLOR_MAG[ringList[k + 3]]), f = ringList[k + 4];
      ctx.beginPath(); ctx.arc(ringList[k], ringList[k + 1], ringList[k + 2] + 3 + 10 * f, 0, 2 * Math.PI);
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${(1 - f).toFixed(3)})`; ctx.stroke();
    }
  }
}
