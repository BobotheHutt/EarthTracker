// Research view "Analyze an area": the standard plots for the quakes of one area, and the data to download. The area is
// the map view (it follows the map) or a box drawn on the map. The quakes: every USGS M4+ quake since 1900 (the History
// catalogue, <ver>/all.bin.gz, about 4 MB once, kept by browsers for good), this year's daily file and the live feed's
// newer USGS quakes; or, on request, smaller quakes asked from USGS for the area (split into requests of at most 20,000).
// The math is in js/analysis/area-tools.js.
import { decodeQuakes } from '../analysis/history-codec.js';
import { mainshocks } from '../analysis/earth-tides.js';
import { AREA, maxOf, boxOf, select, fmd, depthHist, omoriFit, omoriRates, afterDays, toCsv, toGeoJson, planUsgs } from '../analysis/area-tools.js';
import { fetchBytes } from './history-layer.js';
import { escapeHtml } from '../util.js';

const DAY = 86400e3, YEAR = 365.25 * DAY;
const USGS = 'https://earthquake.usgs.gov/fdsnws/event/1/';
const GRID = 'rgba(148, 163, 184, 0.15)', TICK = '#94a3b8';
const depthColor = (z) => (!Number.isFinite(z) ? '#94a3b8' : z < 70 ? '#f59e0b' : z < 300 ? '#22c55e' : '#3b82f6');
const fmtDate = (t, span) => { const s = new Date(t).toISOString(); return span > 6 * YEAR ? s.slice(0, 4) : span > 60 * DAY ? s.slice(0, 7) : s.slice(0, 10); };
const big = (n) => n.toLocaleString('en-US');
const qs = (p) => new URLSearchParams(Object.entries(p).map(([k, v]) => [k, String(v)])).toString();

export class AreaLayer {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.shown = false;
    this.tab = 'mt';
    this.box = null;          // a drawn box, or null for the map view
    this.rect = null; this.drawing = null;
    this.usgs = new Map();    // query key -> promise of the USGS set
    this.onMove = () => { if (!this.box) this.schedule(); };
    this.onKey = (e) => { if (e.key === 'Escape' && this.drawing) this.stopDrawing(); };
    this.wire();
  }

  wire() {
    const u = this.ui;
    u.tabs.forEach(b => b.addEventListener('click', () => { this.tab = b.dataset.tab; this.render(); }));
    for (const el of [u.from, u.to, u.min, u.dmin, u.dmax, u.main]) el?.addEventListener('change', () => this.schedule(el === u.main ? 0 : 150));
    u.draw.addEventListener('click', () => (this.drawing ? this.stopDrawing() : this.startDrawing()));
    u.view.addEventListener('click', () => this.setBox(null));
    u.csv.addEventListener('click', () => this.download('csv'));
    u.geo.addEventListener('click', () => this.download('geojson'));
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    if (!on) {
      this.map.off('moveend', this.onMove); document.removeEventListener('keydown', this.onKey);
      this.stopDrawing(); this.rect?.remove(); this.chart?.destroy(); this.chart = null;
      return;
    }
    this.map.on('moveend', this.onMove); document.addEventListener('keydown', this.onKey);
    if (this.box) this.drawRect();
    this.load();
  }

  async load() {
    const u = this.ui;
    if (!this.base) {
      u.status.textContent = 'Loading every M4+ quake since 1900 (about 4 MB, once)…';
      this.loading ||= fetchBytes(`${this.h.base}${this.h.manifest.ver}/all.bin.gz`).then(decodeQuakes);
      try { this.base = await this.loading; }
      catch { this.loading = null; if (this.shown) u.status.textContent = "The catalogue couldn't be loaded right now."; return; }
    }
    if (this.shown) this.schedule(0);
  }

  schedule(ms = 250) { clearTimeout(this.timer); this.timer = setTimeout(() => this.update(), ms); }

  // the area now: the drawn box, or the map view (the whole world when zoomed far out)
  area() {
    if (this.box) return this.box;
    const b = this.map.getBounds();
    if (this.map.getZoom() <= 1 || b.getEast() - b.getWest() >= 359) return boxOf(-90, 90, -180, 180);
    return boxOf(b.getSouth(), b.getNorth(), b.getWest(), b.getEast());
  }
  filters() {
    const u = this.ui, yr = (el, d) => { const v = parseInt(el.value, 10); return Number.isFinite(v) ? v : d; };
    const nowY = new Date().getUTCFullYear(), from = Math.max(1900, Math.min(nowY, yr(u.from, 1900))), to = Math.max(from, Math.min(nowY, yr(u.to, nowY)));
    const num = (el) => { const v = parseFloat(el.value); return Number.isFinite(v) ? v : null; };
    return { from: Date.UTC(from, 0, 1), to: Math.min(Date.now() + DAY, Date.UTC(to + 1, 0, 1)), fromY: from, toY: to, minMag: num(u.min) ?? 4, minDepth: num(u.dmin), maxDepth: num(u.dmax) };
  }

  // the History catalogue, this year's file and the live feed's newer USGS quakes
  liveSet() {
    let last = 0; for (const t of this.h.current?.time || []) if (t > last) last = t;
    const l = (this.h.sm.heatQuakes || []).filter(q => (q.cats?.USGS ?? (q.source === 'USGS' ? q.mag : null)) >= 4 && q.time > last && (!q.type || q.type === 'earthquake'));
    return { n: l.length, time: l.map(q => q.time), lat: l.map(q => q.lat), lon: l.map(q => q.lon), depth: l.map(q => q.depth), mag: l.map(q => q.cats?.USGS ?? q.mag), extra: l.map(q => ({ id: q.id, place: q.place, magType: q.magType })) };
  }

  // smaller quakes from USGS for the area and years
  async usgsSet(box, f, minMag) {
    const key = JSON.stringify([box, f.from, f.to, minMag]);
    if (!this.usgs.has(key)) {
      const p = (async () => {
        this.ui.status.textContent = 'Asking USGS how many quakes there are…';
        const count = async (params) => { const r = await fetch(`${USGS}count?${qs({ ...params, format: 'geojson' })}`); if (!r.ok) throw new Error(`USGS ${r.status}`); return (await r.json()).count; };
        const plan = await planUsgs(box, f.from, f.to, minMag, count);
        if (plan.tooMany) return { tooMany: plan.tooMany };
        const rows = [];
        for (const [i, params] of plan.entries()) {
          this.ui.status.textContent = `Loading the quakes from USGS (${i + 1} of ${plan.length})…`;
          const r = await fetch(`${USGS}query?${qs({ ...params, format: 'geojson', orderby: 'time-asc', limit: AREA.USGS_LIMIT })}`);
          if (!r.ok) throw new Error(`USGS ${r.status}`);
          for (const q of (await r.json()).features) if (Number.isFinite(q.properties.mag) && (!q.properties.type || q.properties.type === 'earthquake'))
            rows.push({ time: q.properties.time, lat: q.geometry.coordinates[1], lon: q.geometry.coordinates[0], depth: q.geometry.coordinates[2], mag: q.properties.mag, id: q.id, place: q.properties.place, magType: q.properties.magType });
        }
        return { n: rows.length, time: rows.map(r => r.time), lat: rows.map(r => r.lat), lon: rows.map(r => r.lon), depth: rows.map(r => r.depth), mag: rows.map(r => r.mag), extra: rows.map(r => ({ id: r.id, place: r.place, magType: r.magType })) };
      })();
      this.usgs.set(key, p);
      p.catch(() => this.usgs.delete(key));
    }
    return this.usgs.get(key);
  }

  async update() {
    if (!this.shown || !this.base) return;
    const u = this.ui, box = this.area(), f = this.filters(), token = (this.token = {});
    u.where.textContent = this.box ? `Area: your box (${box.s.toFixed(1)}° to ${box.n.toFixed(1)}°, ${box.span.toFixed(1)}° wide)` : box.span >= 360 ? 'Area: the whole world' : 'Area: the map view';
    u.view.hidden = !this.box;
    this.usgsFail = false;
    let sets, source;
    if (f.minMag < 4) {
      try {
        const s = await this.usgsSet(box, f, f.minMag);
        if (token !== this.token) return;
        if (s.tooMany) { this.rows = []; this.render(); u.status.textContent = `More than ${big(AREA.USGS_MAX)} quakes of M${f.minMag}+ here in ${f.fromY}–${f.toY}: pick fewer years, a smaller area or a bigger smallest size.`; return; }
        sets = [s]; source = `asked from USGS, M${f.minMag}+`;
      } catch { if (token !== this.token) return; f.minMag = 4; this.usgsFail = true; }
    }
    if (!sets) { sets = [this.base, this.h.current, this.liveSet()]; source = `USGS catalogue, M${f.minMag}+${this.usgsFail ? "; USGS couldn't be reached for smaller ones" : ''}`; }
    this.rows = select(sets, box, f);
    this.source = source; this.f = f;
    this.mainList();
    this.render();
  }

  // the biggest quakes in the selection, for the Aftershocks tab
  mainList() {
    const u = this.ui, top = [...this.rows].sort((a, b) => b.mag - a.mag || b.time - a.time).slice(0, 15), keep = u.main.value;
    u.main.replaceChildren(...top.map((r, i) => { const o = document.createElement('option'); o.value = String(r.time); o.textContent = `M${r.mag.toFixed(1)} ${new Date(r.time).toISOString().slice(0, 10)}${r.place ? ` ${r.place}` : ''}`; if (String(r.time) === keep || (!keep && i === 0)) o.selected = true; return o; }));
  }

  render() {
    const u = this.ui, rows = this.rows || [];
    u.tabs.forEach(b => { const on = b.dataset.tab === this.tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
    u.mainRow.hidden = this.tab !== 'omori';
    u.csv.disabled = u.geo.disabled = !rows.length;
    this.chart?.destroy(); this.chart = null;
    u.table.hidden = this.tab !== 'data'; u.wrap.hidden = this.tab === 'data';
    if (!rows.length) { u.status.textContent = this.rows ? 'No quakes here with these settings.' : u.status.textContent; return; }
    const span = rows[rows.length - 1].time - rows[0].time;
    let note = '';
    try { note = this[`draw_${this.tab}`](rows, span) || ''; } catch (e) { note = `This plot couldn't be drawn (${escapeHtml(e.message)}).`; }
    u.status.innerHTML = `${big(rows.length)} quakes (${escapeHtml(this.source)}, ${this.f.fromY}–${this.f.toY}${rows.length ? `, biggest M${maxOf(rows.map(r => r.mag)).toFixed(1)}` : ''}). ${note}`;
  }

  make(config) {
    const base = { animation: false, responsive: true, maintainAspectRatio: false, parsing: false, normalized: true,
      plugins: { legend: { labels: { color: TICK, boxWidth: 10, font: { size: 10 } } }, tooltip: { intersect: false } } };
    this.chart = new Chart(this.ui.canvas, { ...config, options: { ...base, ...config.options, plugins: { ...base.plugins, ...(config.options?.plugins || {}) } } });
  }
  axis(title, extra = {}) { return { title: { display: !!title, text: title, color: TICK, font: { size: 10 } }, ticks: { color: TICK, font: { size: 10 } }, grid: { color: GRID }, ...extra }; }
  timeAxis(span) { return this.axis('', { type: 'linear', min: this.f.from, max: Math.min(this.f.to, Date.now()), ticks: { color: TICK, font: { size: 10 }, maxTicksLimit: 7, callback: (v) => fmtDate(v, span) } }); }

  // magnitude against time, coloured by depth
  draw_mt(all, span) {
    const MAX = 30000, rows = all.length > MAX ? [...all].sort((a, b) => b.mag - a.mag).slice(0, MAX) : all;
    const groups = [['shallow (<70 km)', '#f59e0b', (z) => z < 70], ['70–300 km', '#22c55e', (z) => z >= 70 && z < 300], ['300+ km', '#3b82f6', (z) => z >= 300], ['depth unknown', '#94a3b8', (z) => !Number.isFinite(z)]];
    this.make({ type: 'scatter', data: { datasets: groups.map(([label, color, fn]) => ({ label, backgroundColor: color + 'b0', borderWidth: 0,
      pointRadius: rows.length > 10000 ? 1.2 : (c) => Math.max(1.5, ((c.raw?.y ?? 4) - 3) * 1.3),
      data: rows.filter(r => fn(r.depth)).map(r => ({ x: r.time, y: r.mag, r })) })).filter(d => d.data.length) },
      options: { scales: { x: this.timeAxis(span), y: this.axis('magnitude') },
        plugins: { tooltip: { callbacks: { label: (c) => `M${c.raw.y.toFixed(1)} ${new Date(c.raw.x).toISOString().slice(0, 16).replace('T', ' ')} · ${Number.isFinite(c.raw.r.depth) ? `${Math.round(c.raw.r.depth)} km` : ''}${c.raw.r.place ? ` · ${c.raw.r.place}` : ''}` } } } } });
    return all.length > MAX ? `The biggest ${big(MAX)} are drawn (down to M${rows[MAX - 1].mag.toFixed(1)}); pick fewer years or a smaller area to see them all.` : 'Each dot is a quake; touch one for its details.';
  }

  // how many quakes so far, all and mainshocks only
  draw_count(rows, span) {
    const main = rows.length <= 60000 ? mainshocks(rows) : null;
    const line = (l) => { const out = [{ x: l[0].time, y: 0 }]; l.forEach((r, i) => out.push({ x: r.time, y: i + 1 })); return out; };
    this.make({ type: 'line', data: { datasets: [
      { label: 'all quakes', data: line(rows), borderColor: '#38bdf8', borderWidth: 1.5, pointRadius: 0, stepped: true },
      ...(main?.length ? [{ label: 'mainshocks only (aftershocks left out)', data: line(main), borderColor: '#f59e0b', borderWidth: 1.5, pointRadius: 0, stepped: true }] : [])
    ] }, options: { scales: { x: this.timeAxis(span), y: this.axis('quakes so far') }, plugins: { tooltip: { callbacks: { title: (c) => fmtDate(c[0].raw.x, 0), label: (c) => `${c.dataset.label}: ${big(c.raw.y)}` } } } } });
    return `A steeper line is a busier time.${main ? ` Aftershocks left out by the Gardner-Knopoff windows: ${big(main.length)} mainshocks.` : ' (Too many quakes to separate the aftershocks here.)'} A jump at a date can also be the catalogue improving: worldwide, USGS lists M4.5+ quakes fully only since about 1973.`;
  }

  // size distribution: count at or above each size (log), the fitted Gutenberg-Richter line above Mc
  draw_size(rows) {
    const r = fmd(rows.map(x => x.mag));
    if (!r) return '';
    const fit = r.b ? [{ x: r.mc, y: 10 ** (r.a - r.b * r.mc) }, { x: r.bins[r.bins.length - 1].m, y: 10 ** (r.a - r.b * r.bins[r.bins.length - 1].m) }] : [];
    this.make({ type: 'scatter', data: { datasets: [
      { label: 'at or above this size', data: r.bins.map(b => ({ x: b.m, y: b.cum })), backgroundColor: '#38bdf8', pointRadius: 3 },
      { label: 'this size', data: r.bins.filter(b => b.n).map(b => ({ x: b.m, y: b.n })), backgroundColor: '#94a3b8', pointRadius: 2, pointStyle: 'rect' },
      ...(fit.length ? [{ label: `fit above M${r.mc.toFixed(1)}: b = ${r.b.toFixed(2)}`, type: 'line', data: fit, borderColor: '#f59e0b', borderWidth: 1.5, pointRadius: 0 }] : [])
    ] }, options: { scales: { x: this.axis('magnitude', { type: 'linear' }), y: this.axis('number of quakes', { type: 'logarithmic', ticks: { color: TICK, font: { size: 10 }, callback: (v) => (Math.log10(v) % 1 === 0 ? big(v) : '') } }) },
      plugins: { tooltip: { callbacks: { label: (c) => `M${c.raw.x.toFixed(1)}${c.datasetIndex === 0 ? '+' : ''}: ${big(Math.round(c.raw.y))}` } } } } });
    return r.b ? `Recorded fully from about M${r.mc.toFixed(1)} (where the counts stop rising, plus 0.2). Above it, b = ${r.b.toFixed(2)} ± ${r.sb.toFixed(2)} (${big(r.n)} quakes): each step of one magnitude has about ${(10 ** r.b).toFixed(0)} times fewer quakes. Typical b is about 1; fewer than 50 quakes gives a rough number.` : 'Too few quakes for a b-value.';
  }

  // depth histogram
  draw_depth(rows) {
    const z = rows.filter(r => Number.isFinite(r.depth)), step = maxOf(z.map(r => r.depth)) > 200 ? 20 : 10, h = depthHist(z, step);
    this.make({ type: 'bar', data: { labels: h.map(b => `${b.from}`), datasets: [{ label: 'quakes', data: h.map((b, i) => ({ x: i, y: b.n })), backgroundColor: h.map(b => depthColor(b.from)), barPercentage: 1, categoryPercentage: 1 }] },
      options: { indexAxis: 'x', scales: { x: this.axis(`depth (km, ${step} km steps)`, { type: 'category' }), y: this.axis('quakes') }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: (c) => `${h[c[0].dataIndex].from}–${h[c[0].dataIndex].to} km`, label: (c) => `${big(c.raw.y)} quakes` } } } } });
    const shallow = z.filter(r => r.depth < 70).length;
    return `${Math.round(100 * shallow / (z.length || 1))}% shallower than 70 km. Many quakes are put at 10 or 33 km when their depth isn't known well: a spike there is the catalogue, not the Earth.`;
  }

  // aftershock decay after the chosen quake, with the Omori fit
  draw_omori(rows) {
    const main = rows.find(r => String(r.time) === this.ui.main.value) || [...rows].sort((a, b) => b.mag - a.mag)[0];
    const T = Math.max(1, Math.min(AREA.OMORI_DAYS, (Date.now() - main.time) / DAY)), S = AREA.OMORI_FROM_D;
    const days = afterDays(rows, main, T), fit = omoriFit(days, S, T), rates = omoriRates(days, S, T).filter(b => b.n);
    const curve = fit ? Array.from({ length: 40 }, (_, i) => { const t = 10 ** (Math.log10(S) + i * (Math.log10(T) - Math.log10(S)) / 39); return { x: t, y: fit.K / (t + fit.c) ** fit.p }; }) : [];
    const logAx = (title) => this.axis(title, { type: 'logarithmic', ticks: { color: TICK, font: { size: 10 }, callback: (v) => (Math.abs(Math.log10(v) % 1) < 1e-9 ? (v >= 1 ? big(v) : String(v)) : '') } });
    this.make({ type: 'scatter', data: { datasets: [
      { label: 'aftershocks per day', data: rates.map(b => ({ x: b.t, y: b.rate })), backgroundColor: '#38bdf8', pointRadius: 3 },
      ...(fit ? [{ label: `Omori fit: p = ${fit.p.toFixed(2)}`, type: 'line', data: curve, borderColor: '#f59e0b', borderWidth: 1.5, pointRadius: 0 }] : [])
    ] }, options: { scales: { x: logAx('days after the quake'), y: logAx('quakes per day') }, plugins: { tooltip: { callbacks: { label: (c) => `${c.raw.x < 1 ? `${(c.raw.x * 24).toFixed(1)} h` : `${c.raw.x.toFixed(1)} days`}: ${c.raw.y.toFixed(c.raw.y < 1 ? 2 : 0)} a day` } } } } });
    const when = new Date(main.time).toISOString().slice(0, 10);
    return fit
      ? `After the M${main.mag.toFixed(1)} of ${when}: ${big(days.length)} quakes in the area within ${Math.round(T)} days. The rate fell as 1/(t + c)^p with p = ${fit.p.toFixed(2)}, c = ${fit.c < 0.1 ? `${(fit.c * 24 * 60).toFixed(0)} min` : `${fit.c.toFixed(2)} days`} (most sequences have p near 1: ten times later, about ten times fewer a day). Draw a box around the sequence for a cleaner fit; other quakes in the area count too.`
      : `After the M${main.mag.toFixed(1)} of ${when}: only ${days.length} later quakes in the area, too few to fit (10 needed). Try smaller quakes from USGS.`;
  }

  // the table: the biggest quakes, and the downloads below
  draw_data(rows) {
    const top = [...rows].sort((a, b) => b.mag - a.mag || a.time - b.time).slice(0, 20);
    this.ui.table.innerHTML = `<table class="oaf-table ar-table"><tr><th>size</th><th>date (UTC)</th><th>depth</th><th>where</th></tr>${top.map(r => `<tr><td>M${r.mag.toFixed(1)}</td><td>${new Date(r.time).toISOString().slice(0, 16).replace('T', ' ')}</td><td>${Number.isFinite(r.depth) ? `${Math.round(r.depth)} km` : ''}</td><td>${r.place ? escapeHtml(r.place) : `${r.lat.toFixed(2)}, ${r.lon.toFixed(2)}`}</td></tr>`).join('')}</table>`;
    return `The ${top.length} biggest. Download them all below, as CSV (spreadsheets) or GeoJSON (maps).`;
  }

  download(kind) {
    const rows = this.rows || []; if (!rows.length) return;
    const blob = new Blob([kind === 'csv' ? toCsv(rows) : toGeoJson(rows)], { type: kind === 'csv' ? 'text/csv' : 'application/geo+json' });
    const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = `earthtracker-quakes-${this.f.fromY}-${this.f.toY}.${kind === 'csv' ? 'csv' : 'geojson'}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // drawing a box: click one corner, then the other (Escape or the button again cancels)
  startDrawing() {
    const u = this.ui;
    this.drawing = { a: null, preview: null };
    u.draw.textContent = '✕ Cancel'; u.draw.classList.add('active');
    u.where.textContent = 'Click one corner of the area on the map, then the opposite corner.';
    this.map.getContainer().classList.add('ar-drawing');
    this.ui.body.classList.add('ar-drawing-now');   // the panel shrinks so more of the map can be clicked
    this.h.clicksTaken = true;      // the historical layer's cards stay out of the way while drawing
    this.clickFn = (e) => {
      const d = this.drawing; if (!d) return;
      if (!d.a) { d.a = e.latlng; return; }
      const a = d.a, b = e.latlng;
      this.stopDrawing();
      this.setBox(boxOf(Math.min(a.lat, b.lat), Math.max(a.lat, b.lat), Math.min(a.lng, b.lng), Math.max(a.lng, b.lng)), [a, b]);
    };
    this.moveFn = (e) => {
      const d = this.drawing; if (!d?.a) return;
      if (!d.preview) d.preview = L.rectangle([d.a, e.latlng], { color: '#38bdf8', weight: 1.5, dashArray: '5 4', fillOpacity: 0.05, interactive: false }).addTo(this.map);
      else d.preview.setBounds([d.a, e.latlng]);
    };
    this.map.on('click', this.clickFn); this.map.on('mousemove', this.moveFn);
  }
  stopDrawing() {
    if (!this.drawing) return;
    this.drawing.preview?.remove(); this.drawing = null;
    this.map.off('click', this.clickFn); this.map.off('mousemove', this.moveFn);
    this.map.getContainer().classList.remove('ar-drawing');
    this.ui.body.classList.remove('ar-drawing-now');
    this.h.clicksTaken = false;
    this.ui.draw.textContent = '▭ Draw a box'; this.ui.draw.classList.remove('active');
    this.schedule(0);
  }
  setBox(box, corners) {
    this.box = box;
    this.corners = corners || null;
    this.rect?.remove(); this.rect = null;
    if (box) this.drawRect();
    this.schedule(0);
  }
  drawRect() {
    this.rect?.remove();
    const c = this.corners || [[this.box.s, this.box.w], [this.box.n, this.box.w + this.box.span]];
    this.rect = L.rectangle(c, { color: '#38bdf8', weight: 1.5, fillOpacity: 0.04, interactive: false }).addTo(this.map);
  }
}
