// Research view "Cross-section": cut a slice through the Earth along a line and see the quakes from the side, distance
// along the line across and depth down. Where one plate dives under another the quakes trace it as a slanted band (the
// Wadati-Benioff zone) down to as much as 700 km. Facts only.
// Draw a line on the map (the Draw a line button, then a drag or two clicks) or pick a preset; every M4+ quake since 1900 within the chosen width of the line is
// projected onto it along the great circle. Quakes come from the historical layer's area files (only the areas the
// slice crosses) and this year's daily file.
import { dotColor, regionOf } from '../analysis/history-codec.js';
import { DrawGesture } from './draw-gesture.js';

const R = 6371;
const RAD = Math.PI / 180;
const MAX_KM = 4000;
export const PRESETS = {
  japan: [[38.3, 145.5], [38.3, 128.5]],
  chile: [[-23.5, -72.5], [-23.5, -60]],
  tonga: [[-20.5, -172], [-19, -182]]
};

// great-circle helpers (degrees in, km out)
function dist(a, b) {
  const [p1, p2] = [a[0] * RAD, b[0] * RAD], dp = p2 - p1, dl = (b[1] - a[1]) * RAD;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
function bearing(a, b) {
  const [p1, p2] = [a[0] * RAD, b[0] * RAD], dl = (b[1] - a[1]) * RAD;
  return Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));
}
function dest(a, brg, km) {
  const p1 = a[0] * RAD, l1 = a[1] * RAD, d = km / R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(brg));
  const l2 = l1 + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [p2 / RAD, l2 / RAD];
}
// points along the great circle from a to b, with longitudes kept continuous (so a line across 180 draws the short way)
function along(a, b, n) {
  const L = dist(a, b), brg = bearing(a, b), out = [];
  let prev = a[1];
  for (let i = 0; i <= n; i++) {
    const p = dest(a, brg, (L * i) / n);
    p[1] += 360 * Math.round((prev - p[1]) / 360); prev = p[1];
    out.push(p);
  }
  return out;
}

export class CrossSection {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.half = +ui.width.value;
    this.pts = [];
    this.shown = false;
    this.group = L.layerGroup();
    this.gesture = new DrawGesture(this.map);
    ui.draw.addEventListener('click', () => (this.gesture.on ? this.gesture.stop(true) : this.startDrawing()));
    ui.width.addEventListener('change', () => { this.half = +ui.width.value; this.update(); });
    ui.presets.forEach(b => b.addEventListener('click', () => { this.pts = PRESETS[b.dataset.xs].map(p => p.slice()); this.update(true); }));
    ui.chart.addEventListener('click', (e) => this.pick(e));
    this.resize = () => this.drawChart();
    window.addEventListener('resize', this.resize);
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    if (on) { this.group.addTo(this.map); this.update(); }
    else { this.gesture.stop(true); this.group.remove(); }
  }

  // drawing the line: drag across the map, or click its two ends (js/map/draw-gesture.js); a drag on the map otherwise
  // pans it as usual, and clicks on the map leave the line alone
  startDrawing() {
    const u = this.ui, old = this.pts;
    u.draw.textContent = '✕ Cancel'; u.draw.classList.add('active');
    u.hint.textContent = 'Drag across the map from one end of the line to the other (or click both ends).';
    u.body.classList.add('drawing-now');   // the panel shrinks so more of the map can be drawn on
    this.h.clicksTaken = true;             // no quake cards while drawing
    this.ui.onSlice?.();                   // (and opens if it was folded: the Cancel button is in it)
    this.gesture.start({
      onPreview: (a, b) => {
        this.group.clearLayers();
        L.polyline([a, b], { color: '#f8fafc', weight: 2, dashArray: '6 5', interactive: false }).addTo(this.group);
        L.circleMarker(a, { radius: 5, color: '#f8fafc', weight: 2, fillColor: '#020617', fillOpacity: 1, interactive: false }).addTo(this.group);
      },
      onFirst: () => { u.hint.textContent = 'Now click the other end.'; },
      onDone: (a, b) => {
        const p = [b.lat, b.lng];
        p[1] += 360 * Math.round((a.lng - p[1]) / 360);   // the second end on the near copy
        this.pts = [[a.lat, a.lng], p];
        this.update();
      },
      onStop: (cancelled) => {
        u.draw.textContent = '✏️ Draw a line'; u.draw.classList.remove('active');
        u.hint.textContent = 'across the map to slice through the Earth, or try:';
        u.body.classList.remove('drawing-now');
        this.h.clicksTaken = false;
        if (cancelled) { this.pts = old; this.update(); }
      }
    });
  }

  // redraw the line on the map and, with two points, load and plot the slice
  async update(fit) {
    this.group.clearLayers();
    const [a, b] = this.pts;
    const u = this.ui;
    const end = (p, name) => L.circleMarker(p, { radius: 5, color: '#f8fafc', weight: 2, fillColor: '#020617', fillOpacity: 1, interactive: false })
      .bindTooltip(name, { permanent: true, direction: 'top', className: 'xs-label' }).addTo(this.group);
    if (!a) { u.chartWrap.hidden = true; u.status.textContent = ''; return; }
    if (!b) { end(a, 'A'); u.chartWrap.hidden = true; return; }
    const L_km = dist(a, b);
    if (L_km > MAX_KM) { this.pts = []; this.update(); u.status.textContent = `That's ${Math.round(L_km).toLocaleString()} km: draw a line up to ${MAX_KM.toLocaleString()} km.`; return; }
    // the line and the band either side of it
    const n = Math.max(8, Math.ceil(L_km / 50)), line = along(a, b, n);
    const side = (s) => line.map((p, i) => {
      const nxt = line[Math.min(n, i + 1)], prv = line[Math.max(0, i - 1)];
      const q = dest(p, bearing(prv, nxt) + (s * Math.PI) / 2, this.half);
      q[1] += 360 * Math.round((p[1] - q[1]) / 360);
      return q;
    });
    const left = side(-1), right = side(1);
    L.polygon(left.concat(right.slice().reverse()), { color: '#38bdf8', weight: 1, dashArray: '4 4', fillColor: '#38bdf8', fillOpacity: 0.08, interactive: false }).addTo(this.group);
    L.polyline(line, { color: '#f8fafc', weight: 2, interactive: false }).addTo(this.group);
    end(a, 'A'); end(b, 'B');
    if (fit) {   // zoom to the slice, below the panel (it covers the top left of the map)
      const panel = document.getElementById('research-note'), mapBox = this.map.getContainer().getBoundingClientRect();
      const below = panel && !panel.hidden ? Math.max(0, panel.getBoundingClientRect().bottom - mapBox.top) : 0;
      const room = below < mapBox.height * 0.7;
      this.map.fitBounds(L.latLngBounds(left.concat(right)), { paddingTopLeft: [30, room ? below + 30 : 30], paddingBottomRight: [30, 40], maxZoom: 6 });
    }

    // the areas the band crosses
    const keys = new Set();
    for (const s of [left, line, right]) for (const p of s) {
      const k = regionOf(p[0], ((p[1] + 180) % 360 + 360) % 360 - 180);
      if (this.h.manifest.regions[k]) keys.add(k);
    }
    const token = (this.token = {});
    u.status.textContent = 'Loading the quakes along the line…';
    let files;
    try { files = (await Promise.all([...keys].map(k => this.h.region(k)))).concat([this.h.current]); }
    catch (e) { console.warn('Cross-section:', e); u.status.textContent = "The quakes couldn't be loaded right now."; return; }
    if (token !== this.token) return;   // the line changed while loading
    // project every quake near the line onto it: along-track and cross-track distance on the great circle
    const brg = bearing(a, b), quakes = [];
    for (const d of files) for (let i = 0; i < d.n; i++) {
      const q = [d.lat[i], d.lon[i]], d13 = dist(a, q) / R;
      if (d13 * R > L_km + this.half + 50) continue;
      const t = bearing(a, q) - brg;
      const xt = Math.asin(Math.sin(d13) * Math.sin(t)) * R;
      if (Math.abs(xt) > this.half) continue;
      const at = Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.cos(xt / R)))) * R * Math.sign(Math.cos(t) || 1);
      if (at < 0 || at > L_km) continue;
      quakes.push({ x: at, depth: Math.max(0, d.depth[i]), mag: d.mag[i], time: d.time[i], lat: d.lat[i], lon: d.lon[i] });
    }
    quakes.sort((p, q) => p.mag - q.mag);   // small first, big on top
    this.slice = { L: L_km, quakes };
    u.status.textContent = `${quakes.length.toLocaleString()} quakes within ${this.half} km of the line, ${Math.round(L_km).toLocaleString()} km long.`;
    u.pick.textContent = 'Click a dot for its details.';
    u.chartWrap.hidden = false;
    this.drawChart();
  }

  // the side view: distance along the line across, depth down
  drawChart() {
    const s = this.slice, c = this.ui.chart;
    if (!s || this.ui.chartWrap.hidden) return;
    const w = c.clientWidth || 340, h = c.clientHeight || 190, r = window.devicePixelRatio || 1;
    c.width = w * r; c.height = h * r;
    const ctx = c.getContext('2d');
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, w, h);
    let deepest = 0; for (const q of s.quakes) if (q.depth > deepest) deepest = q.depth;
    const maxD = Math.max(100, Math.ceil(deepest / 100) * 100);
    const pad = { l: 34, r: 8, t: 14, b: 18 }, pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const X = (km) => pad.l + (km / s.L) * pw, Y = (d) => pad.t + (d / maxD) * ph;
    this.chartMap = { X, Y, pad, pw, ph, maxD };
    // axes and grid
    ctx.font = '10px system-ui, sans-serif'; ctx.fillStyle = '#94a3b8'; ctx.strokeStyle = '#334155'; ctx.lineWidth = 1;
    const dStep = maxD > 400 ? 200 : 100;
    for (let d = 0; d <= maxD; d += dStep) {
      ctx.beginPath(); ctx.moveTo(pad.l, Y(d)); ctx.lineTo(w - pad.r, Y(d)); ctx.stroke();
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(`${d}`, pad.l - 4, Y(d));
    }
    ctx.save(); ctx.translate(9, pad.t + ph / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText('depth (km)', 0, 0); ctx.restore();
    const kStep = [100, 200, 250, 500, 1000].find(k => s.L / k <= 6) || 1000;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let k = 0; k <= s.L; k += kStep) ctx.fillText(k ? `${k} km` : 'A', X(k), h - pad.b + 4);
    ctx.textAlign = 'right'; ctx.fillText('B', w - pad.r, 1);
    ctx.textAlign = 'left'; ctx.fillText('A', pad.l, 1);
    // how much depth is stretched compared with distance
    const ex = (ph / maxD) / (pw / s.L);
    if (ex > 1.3) { ctx.textAlign = 'right'; ctx.fillText(`depth stretched ${ex.toFixed(1)}x`, w - pad.r, h - pad.b - 12); }
    // the quakes, in the map's colours
    for (const q of s.quakes) {
      const [cr, cg, cb] = dotColor(q.mag), rad = Math.max(1.2, 1.2 + (q.mag - 4) * 1.6);
      ctx.beginPath(); ctx.arc(X(q.x), Y(q.depth), rad, 0, 2 * Math.PI);
      ctx.fillStyle = `rgba(${cr},${cg},${cb},0.55)`; ctx.fill();
    }
    if (this.picked) { ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X(this.picked.x), Y(this.picked.depth), 6, 0, 2 * Math.PI); ctx.stroke(); }
  }

  pick(e) {
    const s = this.slice, m = this.chartMap;
    if (!s || !m) return;
    const rect = this.ui.chart.getBoundingClientRect(), px = e.clientX - rect.left, py = e.clientY - rect.top;
    let best = null, bd = 10;
    for (const q of s.quakes) { const dd = Math.hypot(m.X(q.x) - px, m.Y(q.depth) - py); if (dd <= bd + (best && q.mag > best.mag ? 1 : 0)) { bd = dd; best = q; } }
    this.picked = best;
    this.ui.pick.textContent = best
      ? `M${best.mag.toFixed(1)} · ${new Date(best.time).toISOString().slice(0, 10)} · ${best.depth.toFixed(0)} km deep · ${Math.round(best.x)} km from A`
      : 'Click a dot for its details.';
    this.drawChart();
  }
}
