// Research view "Energy over time": how much energy the quakes in the area on screen released, year by year since 1900,
// with a running total, and the biggest quakes marked on the map (energyOver in js/analysis/energy.js). The quakes are the
// time-lapse's M5+ file (<ver>/replay-m5.bin.gz, kept by browsers for good), this year's daily file, and USGS's newer
// quakes from the live feed; smaller quakes add well under 1% of the energy. Moving or zooming the map changes the area.
import { energyOver, magOf, joules } from '../analysis/energy.js';
import { decodeQuakes } from '../analysis/history-codec.js';
import { fetchBytes } from './history-layer.js';

const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const pct = (x) => (x >= 0.1 ? `${Math.round(100 * x)}%` : x >= 0.01 ? `${(100 * x).toFixed(1)}%` : 'under 1%');
// two significant figures: 1,413 -> 1,400
const times = (x) => { const r = Number(x.toPrecision(2)); return r >= 1e6 ? `${(r / 1e6).toLocaleString()} million` : r.toLocaleString(); };

export class EnergyLayer {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.group = L.featureGroup();   // a feature group passes on its markers' card events
    this.group.on('popupopen', () => { this.cardOpen = true; });
    this.group.on('popupclose', () => { this.cardOpen = false; this.update(); });
    this.shown = false; this.log = false; this.timer = null;
    this.onMove = () => { clearTimeout(this.wait); this.wait = setTimeout(() => this.update(), 150); };
    ui.scale?.addEventListener('click', () => { this.log = !this.log; ui.scale.setAttribute('aria-pressed', String(this.log)); ui.scale.textContent = this.log ? 'Even scale' : 'Log scale'; this.chart(); });
    ui.canvas?.addEventListener('pointermove', (e) => this.hover(e));
    ui.canvas?.addEventListener('pointerdown', (e) => this.hover(e));
    ui.canvas?.addEventListener('pointerleave', () => { this.hoverYear = null; this.chart(); this.say(); });
    new ResizeObserver(() => this.chart()).observe(ui.canvas);
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    clearInterval(this.timer); this.timer = null;
    if (!on) { this.group.remove(); this.group.clearLayers(); this.topKey = null; this.map.off('moveend', this.onMove); return; }
    this.group.addTo(this.map);
    this.map.on('moveend', this.onMove);
    this.timer = setInterval(() => this.update(), 60e3);   // a big quake in the live feed shows within a minute
    this.load();
  }

  async load() {
    const u = this.ui, man = this.h.manifest;
    if (!man?.replay) { u.status.textContent = 'Not published yet: it appears after the next daily update of the historical data.'; return; }
    if (!this.base) {
      u.status.textContent = 'Loading the M5+ quakes since 1900 (about 0.8 MB)…';
      try { this.base = decodeQuakes(await fetchBytes(`${this.h.base}${man.ver}/${man.replay}`)); }
      catch { u.status.textContent = "The quakes couldn't be loaded right now."; return; }
    }
    this.update();
  }

  // the replay file, this year's file and the live feed's newer USGS quakes, as one set
  quakes() {
    const parts = [this.base, this.h.current];
    let last = 0; for (const t of this.h.current?.time || []) if (t > last) last = t;
    const live = (this.live = []);
    for (const q of this.h.sm.heatQuakes || []) {
      const mag = q.cats?.USGS ?? (q.source === 'USGS' ? q.mag : null);
      if (mag !== null && mag >= 5 && q.time > last && (!q.type || q.type === 'earthquake')) live.push(q);
    }
    const n = parts.reduce((a, d) => a + (d?.n || 0), 0) + live.length, out = { n, time: new Float64Array(n), lat: new Float32Array(n), lon: new Float32Array(n), mag: new Float32Array(n) };
    let k = 0;
    for (const d of parts) if (d) for (let i = 0; i < d.n; i++) { out.time[k] = d.time[i]; out.lat[k] = d.lat[i]; out.lon[k] = d.lon[i]; out.mag[k] = d.mag[i]; k++; }
    for (const q of live) { out.time[k] = q.time; out.lat[k] = q.lat; out.lon[k] = q.lon; out.mag[k] = q.cats?.USGS ?? q.mag; k++; }
    return out;
  }

  update() {
    if (!this.shown || !this.base) return;
    const b = this.map.getBounds(), s = b.getSouth(), n = b.getNorth(), w = b.getWest(), e = b.getEast();
    this.world = e - w >= 359 || this.map.getZoom() <= 1;
    const west = ((w + 180) % 360 + 360) % 360 - 180, span = e - w;
    const inside = this.world ? () => true : (lat, lon) => lat >= s && lat <= n && ((lon - west) % 360 + 360) % 360 <= span;
    this.r = energyOver(this.quakes(), inside, Date.now());
    this.liveCount = this.live.filter(q => inside(q.lat, q.lon)).length;
    this.markers();
    this.say();
    this.chart();
  }

  // the panel's summary line, or the hovered year's
  say() {
    const r = this.r, u = this.ui;
    if (!r) return;
    const where = this.world ? 'Worldwide' : 'In the area on screen';
    if (!r.n) { u.status.textContent = `${where}: no M5+ quakes since ${r.from}. Zoom out or move the map.`; return; }
    const y = this.hoverYear;
    if (y !== null && y !== undefined) {
      const e = r.years[y - r.from], c = r.counts[y - r.from];
      u.status.textContent = c ? `${y}: ${c.toLocaleString()} M5+ quake${c === 1 ? '' : 's'}, together like one M${magOf(e).toFixed(1)}: ${pct(e / r.total)} of all since ${r.from}.` : `${y}: no M5+ quakes here.`;
      return;
    }
    const t = r.top[0], rest = r.bands[0], big = rest < 0.999;
    u.status.textContent = `${where} since ${r.from}: ${r.n.toLocaleString()} M5+ quakes, together like one M${magOf(r.total).toFixed(1)}. ` +
      `The biggest, M${t.mag.toFixed(1)} in ${new Date(t.time).getUTCFullYear()}, released ${pct(t.share)} of it${big ? `; all those below M7 together, ${pct(rest)}` : ''}.` +
      (this.liveCount ? ` Includes ${this.liveCount} from today's live feed.` : '');
  }

  chart() {
    const c = this.ui.canvas, r = this.r;
    if (!c || !r || !this.shown) return;
    const dpr = window.devicePixelRatio || 1, W = c.clientWidth || 300, H = c.clientHeight || 110;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const top = 12, bottom = H - 14, nY = r.years.length, bw = W / nY;
    const max = Math.max(...r.years), lo = Math.max(...r.years) / 1e6;   // log scale: six orders of magnitude (four magnitude steps)
    const hOf = (e) => !e ? 0 : this.log ? Math.max(1, (bottom - top) * Math.max(0, Math.log10(e / lo)) / 6) : Math.max(e > 0 ? 1 : 0, (bottom - top) * e / max);
    // the bars
    for (let i = 0; i < nY; i++) {
      const h = hOf(r.years[i]);
      ctx.fillStyle = r.from + i === this.hoverYear ? '#fde68a' : '#f59e0b';
      ctx.fillRect(i * bw, bottom - h, Math.max(1, bw - 0.6), h);
    }
    // the running total, 0 to 100% of the energy since 1900
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.5; ctx.beginPath();
    let sum = 0;
    for (let i = 0; i < nY; i++) { sum += r.years[i]; const y = bottom - (bottom - top) * sum / (r.total || 1); if (i) ctx.lineTo((i + 1) * bw, y); else ctx.moveTo(0, y); }
    ctx.stroke();
    // axis: decades, and the biggest years named
    ctx.fillStyle = '#94a3b8'; ctx.font = '10px system-ui, sans-serif'; ctx.textBaseline = 'alphabetic';
    for (let y = 1900; y <= r.to; y += 20) { ctx.textAlign = y === 1900 ? 'left' : 'center'; ctx.fillText(String(y), (y - r.from + 0.5) * bw, H - 2); }
    ctx.fillStyle = '#e2e8f0'; ctx.textAlign = 'center';
    const named = [...r.years].map((e, i) => [e, i]).filter(([e]) => e > 0).sort((a, b) => b[0] - a[0]).slice(0, 3);
    for (const [e, i] of named) ctx.fillText(`${r.from + i}`, Math.min(W - 14, Math.max(14, (i + 0.5) * bw)), Math.max(10, bottom - hOf(e) - 3));
  }

  hover(e) {
    if (!this.r) return;
    const box = this.ui.canvas.getBoundingClientRect(), i = Math.floor((e.clientX - box.left) / box.width * this.r.years.length);
    const y = Math.max(this.r.from, Math.min(this.r.to, this.r.from + i));
    if (y === this.hoverYear) return;
    this.hoverYear = y; this.chart(); this.say();
  }

  // the biggest quakes in the area, numbered, with a card each
  markers() {
    const r = this.r, key = r.top.map(q => q.time).join() + this.world;
    if (key === this.topKey || this.cardOpen) return;   // the same five, or a card is open (its pan moves the map): keep them
    this.topKey = key;
    this.group.clearLayers();
    r.top.forEach((q, k) => {
      const m = L.marker([q.lat, q.lon], { icon: L.divIcon({ className: 'en-icon', html: `<b>${k + 1}</b>`, iconSize: [24, 24], iconAnchor: [12, 12] }), keyboard: false, riseOnHover: true });
      const m7 = joules(q.mag) / joules(7);
      // the share of the area as it is when the card opens (the map may have moved since the markers were placed)
      m.bindPopup(() => `<div class="hist-card"><div class="hist-card-title">Energy over time: #${k + 1}</div>
        <div class="hist-quake"><strong>M${q.mag.toFixed(1)}</strong>, ${fmtDate(q.time)}. It released ${pct(joules(q.mag) / (this.r.total || 1))} of all the quake energy ${this.world ? 'in the world' : 'in the area on screen'} since ${this.r.from}${m7 >= 2 ? `, as much as about ${times(m7)} M7 quakes` : ''}.</div>
        <div class="hist-sum hist-muted">Each step of one magnitude is about 32 times the energy.</div></div>`,
        { maxWidth: 300, className: 'quake-popup hist-popup', autoPanPaddingTopLeft: [50, this.ui.panelBottom?.() || 75] });
      this.group.addLayer(m);
    });
  }
}
