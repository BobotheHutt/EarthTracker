// Research view "Tides & full moons": the Earth tide right now (the pull of the Moon and the Sun, shaded on one canvas,
// highest under the Moon and opposite it), where the Moon and the Sun are overhead, the Moon's phase and the next full
// and new moon, and two charts from the daily file daily/<day>/tides.json.gz (testTides in js/analysis/earth-tides.js,
// which also says what the backtest found): past quakes by the Moon's phase and by the local tide. Click a place for its
// tide now.
import { bodies, tidePull, tidePhase, nextPhase, phaseName, pullAt } from '../analysis/earth-tides.js';
import { fetchBytes } from './history-layer.js';
import { CanvasLayer } from './timelapse.js';

const MOONS = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'];
const CELL = 3;   // degrees
const fmtDay = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const hm = (ms) => { const m = Math.round(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
// pull -0.7 (low) .. +1.5 (high): dark to teal
function shade(w) {
  const f = Math.max(0, Math.min(1, (w + 0.7) / 2.2));
  return `rgba(${Math.round(20 + 30 * f)},${Math.round(60 + 160 * f)},${Math.round(90 + 120 * f)},${(0.03 + 0.62 * f).toFixed(2)})`;
}

export class TidesLayer {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.layer = new CanvasLayer(() => this.draw(), 'td-canvas');
    this.onClick = (e) => this.click(e);
    this.shown = false; this.timer = null;
    const icon = (ch, cls) => L.divIcon({ className: `td-icon ${cls}`, html: ch, iconSize: [26, 26], iconAnchor: [13, 13] });
    this.moon = L.marker([0, 0], { icon: icon('🌕', 'td-moon'), interactive: false, keyboard: false });
    this.sun = L.marker([0, 0], { icon: icon('☀️', 'td-sun'), interactive: false, keyboard: false });
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    clearInterval(this.timer); this.timer = null;
    if (!on) { this.layer.remove(); this.moon.remove(); this.sun.remove(); this.map.off('click', this.onClick); return; }
    this.layer.addTo(this.map); this.moon.addTo(this.map); this.sun.addTo(this.map);
    this.map.on('click', this.onClick);
    this.timer = setInterval(() => this.tick(), 120e3);   // the Moon's spot moves about half a degree a minute
    this.tick();
    this.load();
  }

  tick() {
    const now = Date.now(), b = (this.b = bodies(now));
    this.moon.setLatLng(b.moon.at); this.sun.setLatLng(b.sun.at);
    const el = this.moon.getElement(); if (el) el.textContent = MOONS[Math.floor(((b.elongation + 22.5) % 360) / 45) % 8];
    const lit = Math.round(50 * (1 - Math.cos(b.elongation * Math.PI / 180)));
    const full = nextPhase(now, 180), nw = nextPhase(now, 0);
    // spring tides come around new and full moon, neap tides around the quarters
    const spring = Math.abs(Math.cos(b.elongation * Math.PI / 180)) > 0.7;
    this.ui.now.textContent = `${phaseName(b.elongation)}, ${lit}% lit. Full moon ${fmtDay(full)}, new moon ${fmtDay(nw)}. ` +
      (spring ? 'Spring tides now: the biggest of the month.' : Math.abs(Math.cos(b.elongation * Math.PI / 180)) < 0.4 ? 'Neap tides now: the smallest of the month.' : 'Tides between spring and neap.');
    this.draw();
    this.charts();
  }

  async load() {
    if (!this.h.manifest?.tides) { this.ui.status.textContent = 'The record charts appear after the next daily update of the historical data.'; return; }
    try {
      if (!this.data) this.data = JSON.parse(new TextDecoder().decode(await fetchBytes(`${this.h.base}daily/${this.h.manifest.day}/tides.json.gz`)));
    } catch { this.ui.status.textContent = "The record charts couldn't be loaded right now."; return; }
    this.ui.status.textContent = '';
    this.charts();
  }

  // two bar charts: past quakes by the Moon's phase (today's phase marked) and by the local tide
  charts() {
    const d = this.data, u = this.ui;
    if (!d || !this.b) return;
    const t = d.test, s = d.settings, now = Math.floor(((this.b.elongation + 22.5) % 360) / 45) % 8;
    const bars = (counts, labels, mark) => {
      const mean = counts.reduce((a, x) => a + x, 0) / counts.length, top = Math.max(...counts.map(x => x / mean), 1.15);
      return `<div class="td-bars">${counts.map((x, i) => `<div class="td-bar${i === mark ? ' td-now' : ''}" title="${(100 * x / mean - 100).toFixed(1)}% against even"><i style="height:${(48 * x / mean / top).toFixed(1)}px"></i><span>${labels[i]}</span></div>`).join('')}<b class="td-even" style="bottom:calc(14px + 48px * ${(1 / top).toFixed(3)})"></b></div>`;
    };
    const tideLabels = ['low', '', '', 'rising', '', '', 'high', '', '', 'falling', '', ''];
    u.charts.innerHTML = `<div class="td-chart"><div class="td-ct">${t.moon.n.toLocaleString()} M${s.MIN_MAG}+ quakes since ${s.FROM}, by the Moon's phase</div>${bars(t.moon.bins, MOONS, now)}</div>
      <div class="td-chart"><div class="td-ct">The same quakes, by the tide where they struck</div>${bars(t.tide.bins, tideLabels, -1)}</div>`;
  }

  draw() {
    const c = this.layer.c, b = this.b;
    if (!c || !b || !this.shown) return;
    const map = this.map, r = window.devicePixelRatio || 1, ctx = c.getContext('2d');
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const size = map.getSize(), bb = map.getBounds(), west = Math.floor(bb.getWest() / CELL) * CELL, east = bb.getEast();
    const s = Math.max(-85, bb.getSouth() - CELL), n = Math.min(85, bb.getNorth() + CELL);
    c.style.filter = `blur(${Math.max(4, Math.min(40, 256 * 2 ** map.getZoom() / 360 * CELL * 0.6)).toFixed(0)}px)`;
    for (let lon = west; lon <= east; lon += CELL) for (let lat = Math.floor(s / CELL) * CELL; lat < n; lat += CELL) {
      const p0 = map.latLngToContainerPoint([lat + CELL, lon]), p1 = map.latLngToContainerPoint([lat, lon + CELL]);
      if (p1.x < -60 || p0.x > size.x + 60 || p1.y < -60 || p0.y > size.y + 60) continue;
      ctx.fillStyle = shade(tidePull(lat + CELL / 2, ((lon + CELL / 2 + 180) % 360 + 360) % 360 - 180, b));
      ctx.fillRect(p0.x, p0.y, p1.x - p0.x + 1, p1.y - p0.y + 1);
    }
  }

  click(e) {
    if (this.h.sm.tools?.rulerOn) return;
    if (e.originalEvent?.target?.closest?.('.leaflet-interactive, .leaflet-popup')) return;
    const lat = e.latlng.lat, lon = ((e.latlng.lng + 180) % 360 + 360) % 360 - 180, now = Date.now();
    const ph = tidePhase(lat, lon, now);
    // the next high tide, and today's tide against this month's biggest here
    let nextHigh = null;
    for (let k = 1; k <= 26 * 12 && !nextHigh; k++) { const a = pullAt(lat, lon, now + (k - 1) * 300e3), m = pullAt(lat, lon, now + k * 300e3), z = pullAt(lat, lon, now + (k + 1) * 300e3); if (m >= a && m >= z && k > 1) nextHigh = now + k * 300e3; }
    const dayRange = (t0) => { let lo = Infinity, hi = -Infinity; for (let k = 0; k < 75; k++) { const w = pullAt(lat, lon, t0 + k * 20 * 60e3); lo = Math.min(lo, w); hi = Math.max(hi, w); } return hi - lo; };
    const today = dayRange(now - 12.5 * 3600e3);
    let most = today; for (let dd = -15; dd <= 15; dd++) most = Math.max(most, dayRange(now - 12.5 * 3600e3 + dd * 86400e3));
    const state = !ph ? 'The tide here is very small right now.' : Math.abs(ph.phase) <= 30 ? 'about high tide' : Math.abs(ph.phase) >= 150 ? 'about low tide' : ph.phase < 0 ? 'rising' : 'falling';
    const t = this.data?.test;
    const html = `<div class="hist-card"><div class="hist-card-title">Earth tide here</div>
      <div class="hist-quake"><strong>Now: ${state}</strong>${nextHigh ? `; next high tide in ${hm(nextHigh - now)}` : ''}. Today's tides are ${Math.round(100 * today / most)}% the size of this month's biggest here. The ground rises and falls by up to about 30 cm.</div>
      ${t ? `<div class="hist-trend">In the record, ${(100 * t.tide.nearHigh / t.tide.n).toFixed(1)}% of quakes came within an hour or so of high tide, where an even spread gives 16.7%.</div>` : ''}
      <div class="hist-sum hist-muted">Tides nudge faults a little, but not enough to tell when a quake will come.</div></div>`;
    L.popup({ maxWidth: 320, className: 'quake-popup hist-popup', autoPanPaddingTopLeft: [50, this.ui.panelBottom?.() || 75] }).setLatLng(e.latlng).setContent(html).openOn(this.map);
  }
}
