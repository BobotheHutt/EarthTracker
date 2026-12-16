// Research view "Small vs large" (the b-value): for each place, how big its quakes tend to be, from the daily file
// daily/<day>/bvalue.json.gz (computeBValues in js/analysis/bvalue.js, which also says what the backtest found).
// Drawn on one canvas: each 1-degree place a square in its colour, softened with a blur so the grid doesn't show.
// Red: lower b than the world (relatively more big quakes); blue: higher (mostly small ones). Click a place for its card.
import { perBig, bGroup } from '../analysis/bvalue.js';
import { fetchBytes } from './history-layer.js';
import { CanvasLayer } from './timelapse.js';

const STOPS = [[-1, [215, 25, 28]], [-0.5, [253, 174, 97]], [0, [255, 255, 191]], [0.5, [171, 217, 233]], [1, [44, 123, 182]]];   // the Building up colours
const SPAN = 0.3;   // b this far below or above the world's is full red or full blue
function colorOf(t) {
  t = Math.max(-1, Math.min(1, t));
  for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) {
    const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], f = (t - a) / (b - a);
    return `rgb(${ca.map((x, k) => Math.round(x + (cb[k] - x) * f)).join(',')})`;
  }
  return 'rgb(44,123,182)';
}
const GROUPS = [
  'Among the lowest fifth of places. In the test, places like this had about 1.4 to 1.8 times as many M6+ quakes as their small ones suggested.',
  'In the middle. In the test, places like this had about as many M6+ quakes as their small ones suggested.',
  'Among the highest fifth of places. In the test, places like this had less than half the M6+ quakes their small ones suggested.'
];

export class BValueLayer {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.layer = new CanvasLayer(() => this.draw(), 'bv-canvas');
    this.onClick = (e) => this.click(e);
    this.shown = false;
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    if (!on) { this.layer.remove(); this.map.off('click', this.onClick); return; }
    this.layer.addTo(this.map);
    this.map.on('click', this.onClick);
    this.load();
  }

  async load() {
    const u = this.ui;
    if (!this.h.manifest?.bvalue) { u.status.textContent = 'Not published yet: it appears after the next daily update of the historical data.'; return; }
    try {
      if (!this.data) {
        const d = JSON.parse(new TextDecoder().decode(await fetchBytes(`${this.h.base}daily/${this.h.manifest.day}/bvalue.json.gz`)));
        this.data = d;
        this.byKey = new Map(d.cells.map(c => [this.key(c[0], c[1]), c]));
      }
    } catch { u.status.textContent = "The b-value map couldn't be loaded right now."; return; }
    const d = this.data, y = (t) => new Date(t).getUTCFullYear();
    u.status.textContent = `${d.cells.length.toLocaleString()} places with enough quakes, ${y(d.from)}-${y(d.to)}. World: b ${d.global.toFixed(2)}, about ${Math.round(perBig(d.global))} M5s for each M6.`;
    if (this.shown) this.draw();
  }

  key(lat, lon) { return Math.floor(lat) * 360 + ((Math.floor(lon) % 360) + 360) % 360; }

  draw() {
    const c = this.layer.c, d = this.data;
    if (!c || !d || !this.shown) return;
    const map = this.map, r = window.devicePixelRatio || 1, ctx = c.getContext('2d');
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const size = map.getSize(), b = map.getBounds(), west = b.getWest(), east = b.getEast();
    const z = map.getZoom(), px = 256 * 2 ** z / 360;   // pixels per degree of longitude
    c.style.filter = `blur(${Math.max(2, Math.min(40, px * 0.9)).toFixed(1)}px)`;
    c.style.opacity = '0.75';
    for (const [lat, lon, bv] of d.cells) {
      ctx.fillStyle = colorOf((bv - d.global) / SPAN);
      for (let k = Math.ceil((west - lon - 1) / 360); lon + 360 * k <= east + 1; k++) {
        const p0 = map.latLngToContainerPoint([lat + 0.5, lon + 360 * k - 0.5]), p1 = map.latLngToContainerPoint([lat - 0.5, lon + 360 * k + 0.5]);
        if (p1.x < -50 || p0.x > size.x + 50 || p1.y < -50 || p0.y > size.y + 50) continue;
        ctx.fillRect(p0.x, p0.y, p1.x - p0.x + 0.5, p1.y - p0.y + 0.5);
      }
    }
  }

  click(e) {
    if (!this.data || this.h.sm.tools?.rulerOn) return;
    if (e.originalEvent?.target?.closest?.('.leaflet-interactive, .leaflet-popup')) return;
    const lat = e.latlng.lat, lon = ((e.latlng.lng + 180) % 360 + 360) % 360 - 180, d = this.data;
    const cell = this.byKey.get(this.key(lat, lon));
    const s = d.settings, years = `${new Date(d.from).getUTCFullYear()}-${new Date(d.to).getUTCFullYear()}`;
    const html = cell
      ? `<div class="hist-card"><div class="hist-card-title">Small vs large (b-value)</div>
          <div class="hist-quake"><strong>b ${cell[2].toFixed(2)}</strong> here (world ${d.global.toFixed(2)}): about ${Math.round(perBig(cell[2]))} M5s for each M6, against about ${Math.round(perBig(d.global))} worldwide.
          From ${cell[3].toLocaleString()} quakes of M${s.MC}+, no deeper than ${s.MAX_DEPTH} km, within ${s.R_KM} km in ${years}.</div>
          <div class="hist-trend">${GROUPS[bGroup(cell[2], d)]}</div>
          <div class="hist-sum hist-muted">It tells how big quakes here tend to be, not when the next one comes.</div></div>`
      : `<div class="hist-card"><div class="hist-card-title">Small vs large (b-value)</div><div class="hist-quake">Too few quakes here to tell: fewer than ${s.MIN_N} of M${s.MC}+ within ${s.R_KM} km in ${years}.</div></div>`;
    L.popup({ maxWidth: 320, className: 'quake-popup hist-popup', autoPanPaddingTopLeft: [50, this.ui.panelBottom?.() || 75] }).setLatLng(e.latlng).setContent(html).openOn(this.map);
  }
}
