// Research view "Speeding up?" (accelerating energy release): how much each place's M5+ quakes of the past 15 years
// speed up, from the daily file daily/<day>/accel.json.gz (accelerationMap in js/analysis/acceleration.js, which also
// says what the backtest found). Drawn on one canvas like Small vs large. A click draws that place's running total
// from the historical layer's area files, this year's file and USGS's newer quakes in the live feed, with the same
// curvature fit.
import { counted, curvature, kmBetween, cGroup, benioff } from '../analysis/acceleration.js';
import { regionOf } from '../analysis/history-codec.js';
import { fetchBytes } from './history-layer.js';
import { CanvasLayer } from './timelapse.js';

export const ACCEL_COLORS = ['#e879f9', '#a78bfa', '#60a5fa', '#475569'];
const Y = 365.25 * 86400e3, RAD = Math.PI / 180;
const WORDS = ['speeding up a lot', 'speeding up', 'slightly curved', 'steady or slowing'];

export class AccelerationLayer {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.layer = new CanvasLayer(() => this.draw(), 'ac-canvas');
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

  key(lat, lon) { return Math.floor(lat) * 360 + ((Math.floor(lon) % 360) + 360) % 360; }

  async load() {
    const u = this.ui;
    if (!this.h.manifest?.accel) { u.status.textContent = 'Not published yet: it appears after the next daily update of the historical data.'; return; }
    try {
      if (!this.data) {
        this.data = JSON.parse(new TextDecoder().decode(await fetchBytes(`${this.h.base}daily/${this.h.manifest.day}/accel.json.gz`)));
        this.byKey = new Map(this.data.places.map(p => [this.key(p[0], p[1]), p]));
      }
    } catch { u.status.textContent = "The map couldn't be loaded right now."; return; }
    const d = this.data, o = d.settings, n = d.places.filter(p => p[2] < o.ACCEL_C).length;
    u.status.textContent = `${d.places.length.toLocaleString()} places with ${o.MIN_N}+ M${o.MIN_MAG}+ quakes within ${o.R_KM} km in the past ${o.YEARS} years. ${n.toLocaleString()} of them are speeding up (curvature under ${o.ACCEL_C}).`;
    if (this.shown) this.draw();
  }

  draw() {
    const c = this.layer.c, d = this.data;
    if (!c || !d || !this.shown) return;
    const map = this.map, r = window.devicePixelRatio || 1, ctx = c.getContext('2d');
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const size = map.getSize(), b = map.getBounds(), west = b.getWest(), east = b.getEast();
    const px = 256 * 2 ** map.getZoom() / 360;
    c.style.filter = `blur(${Math.max(1, Math.min(30, px * 0.6)).toFixed(1)}px)`;
    c.style.opacity = '0.85';
    // steady places first and faint, the curved ones on top
    const order = [...d.places].sort((p, q) => q[2] - p[2]);
    for (const [lat, lon, cv] of order) {
      const g = cGroup(cv, d.settings);
      ctx.fillStyle = ACCEL_COLORS[g]; ctx.globalAlpha = g === 3 ? 0.45 : 1;
      for (let k = Math.ceil((west - lon - 1) / 360); lon + 360 * k <= east + 1; k++) {
        const p0 = map.latLngToContainerPoint([lat + 0.5, lon + 360 * k - 0.5]), p1 = map.latLngToContainerPoint([lat - 0.5, lon + 360 * k + 0.5]);
        if (p1.x < -50 || p0.x > size.x + 50 || p1.y < -50 || p0.y > size.y + 50) continue;
        const w = Math.max(5, p1.x - p0.x + 0.5), h = Math.max(5, p1.y - p0.y + 0.5);
        ctx.fillRect((p0.x + p1.x - w) / 2, (p0.y + p1.y - h) / 2, w, h);
      }
    }
    ctx.globalAlpha = 1;
  }

  // the counted quakes within R_KM of (lat, lon) in the past YEARS: area files, this year's file, then the live feed
  async quakesNear(lat, lon, now) {
    const o = this.data.settings, keys = new Set([regionOf(lat, lon)]);
    for (let b = 0; b < 360; b += 30) for (const f of [0.5, 1]) {
      const d = o.R_KM * f / 6371, br = b * RAD, p1 = lat * RAD;
      const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(br));
      const l2 = lon * RAD + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
      keys.add(regionOf(p2 / RAD, ((l2 / RAD + 180) % 360 + 360) % 360 - 180));
    }
    const files = (await Promise.all([...keys].filter(k => this.h.manifest.regions[k]).map(k => this.h.region(k)))).concat([this.h.current]);
    const from = now - o.YEARS * Y, list = [];
    let last = 0;
    for (const d of files) for (let i = 0; i < d.n; i++) {
      if (d === this.h.current) last = Math.max(last, d.time[i]);
      if (d.time[i] < from || d.time[i] >= now || kmBetween(lat, lon, d.lat[i], d.lon[i]) > o.R_KM) continue;
      list.push({ time: d.time[i], lat: d.lat[i], lon: d.lon[i], depth: d.depth[i], mag: d.mag[i] });
    }
    let live = 0;
    for (const q of this.h.sm.heatQuakes || []) {
      const mag = q.cats?.USGS ?? (q.source === 'USGS' ? q.mag : null);
      if (mag === null || q.time <= Math.max(last, this.data.built) || q.time >= now || (q.type && q.type !== 'earthquake')) continue;
      if (kmBetween(lat, lon, q.lat, q.lon) > o.R_KM) continue;
      list.push({ time: q.time, lat: q.lat, lon: q.lon, depth: Number.isFinite(q.depth) ? q.depth : 10, mag });
      if (Math.round(mag * 10) / 10 >= o.MIN_MAG) live++;
    }
    return { qs: counted(list, o), live };
  }

  async click(e) {
    if (!this.data || this.h.sm.tools?.rulerOn) return;
    if (e.originalEvent?.target?.closest?.('.leaflet-interactive, .leaflet-popup')) return;
    const d = this.data, o = d.settings, lat0 = e.latlng.lat, lon0 = ((e.latlng.lng + 180) % 360 + 360) % 360 - 180;
    const p = this.byKey.get(this.key(lat0, lon0));
    const opts = { maxWidth: 340, minWidth: 280, className: 'quake-popup hist-popup', autoPanPaddingTopLeft: [50, this.ui.panelBottom?.() || 75] };
    const title = '<div class="hist-card-title">Speeding up? (accelerating energy)</div>';
    if (!p) {
      L.popup(opts).setLatLng(e.latlng).setContent(`<div class="hist-card">${title}<div class="hist-quake">Too few quakes here to tell: fewer than ${o.MIN_N} of M${o.MIN_MAG}+ no deeper than ${o.MAX_DEPTH} km within ${o.R_KM} km in the past ${o.YEARS} years.</div></div>`).openOn(this.map);
      return;
    }
    const pop = L.popup(opts).setLatLng(e.latlng).setContent(`<div class="hist-card">${title}<div class="hist-quake">Loading this place's quakes…</div></div>`).openOn(this.map);
    const now = Date.now(), from = now - o.YEARS * Y;
    let got;
    try { got = await this.quakesNear(p[0], p[1], now); }
    catch { pop.setContent(`<div class="hist-card">${title}<div class="hist-quake">The quakes couldn't be loaded right now.</div></div>`); return; }
    if (!this.map.hasLayer(pop)) return;
    const f = curvature(got.qs, from, now), g = cGroup(f.c, o), t = d.test, gr = t.groups, k = o.EDGES.indexOf(o.ACCEL_C) + 1;
    // the map shows the daily file's value; keep it in step with the card's (which has today's quakes too)
    if (Math.abs(p[2] - f.c) > 0.005) { p[2] = +f.c.toFixed(3); this.draw(); }
    const share = (a, b) => (100 * a / Math.max(1, b)).toFixed(0);
    const beforeAcc = t.before.groups.slice(0, k).reduce((a, x) => a + x, 0), allAcc = gr.slice(0, k).reduce((a, x) => a + x.share, 0);
    pop.setContent(`<div class="hist-card">${title}
      <div class="hist-quake"><strong>Curvature ${f.c.toFixed(2)}: ${WORDS[g]}.</strong> ${got.qs.length} quakes of M${o.MIN_MAG}+ within ${o.R_KM} km since ${new Date(from).getUTCFullYear()}${got.live ? `, ${got.live} of them from today's live feed` : ''}. Studies called under ${o.ACCEL_C} accelerating.</div>
      ${chart(got.qs, f, from, now)}
      <div class="hist-trend">In the test (${t.years[0]}&ndash;${t.years[t.years.length - 1]}), places speeding up had ${(t.vsBusy.hit / Math.max(0.1, t.vsBusy.expected)).toFixed(1)} times the M${o.BIG}+ quakes of steady places just as busy. Before ${t.before.n} M${o.BIG}+ quakes, ${share(beforeAcc, t.before.n)}% of places were speeding up, against ${(100 * allAcc).toFixed(0)}% of all places at any time.</div>
      <div class="hist-sum hist-muted">A burst of quakes in the last year or two, such as aftershocks, is what usually bends the curve up.</div></div>`);
  }
}

// the running total (steps), the straight line (dashed) and the best curve steepening toward today, as a small SVG
function chart(qs, f, from, now) {
  const W = 300, H = 110, pad = 4, T = (now - from) / Y;
  if (!qs.length) return '';
  let s = 0; const pts = qs.map(q => [(q.time - from) / Y, (s += benioff(q.mag))]);
  const top = s * 1.05, X = (t) => pad + (W - 2 * pad) * t / T, Yp = (e) => H - pad - (H - 2 * pad) * Math.max(0, e) / top;
  let path = `M${X(0).toFixed(1)},${Yp(0).toFixed(1)}`, prev = 0;
  for (const [t, e] of pts) { path += `H${X(t).toFixed(1)}V${Yp(e).toFixed(1)}`; prev = e; }
  path += `H${X(T).toFixed(1)}`;
  const line = `M${X(0).toFixed(1)},${Yp(f.line[0]).toFixed(1)}L${X(T).toFixed(1)},${Yp(f.line[0] + f.line[1] * T).toFixed(1)}`;
  let curve = '';
  if (f.m < 1) for (let i = 0; i <= 60; i++) { const t = T * i / 60, e = f.curve[0] + f.curve[1] * (T - t) ** f.m; curve += `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Yp(e).toFixed(1)}`; }
  const y0 = new Date(from).getUTCFullYear(), y1 = new Date(now).getUTCFullYear();
  return `<svg class="ac-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Running total of energy released">
    <path d="${path}" fill="none" stroke="#e2e8f0" stroke-width="1.5"/>
    <path d="${line}" fill="none" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 3"/>
    ${curve ? `<path d="${curve}" fill="none" stroke="#e879f9" stroke-width="1.5"/>` : ''}
  </svg><div class="ac-axis"><span>${y0}</span><span><i class="ac-k1"></i>running total <i class="ac-k2"></i>straight line${curve ? ' <i class="ac-k3"></i>speeding-up fit' : ''}</span><span>${y1}</span></div>`;
}
