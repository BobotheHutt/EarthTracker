// Research view "ULF signals": the nightly ULF magnetic signal (Z/H around 0.01 Hz) at the USGS observatories that
// have quakes nearby, the past 120 nights scored the way the studies do (js/analysis/ulf.js), from the daily file
// daily/<day>/ulf.json.gz (tools/ulf-fetch.mjs). A chart per station: each night's score, the anomaly line, and the
// M5+ quakes within 150 km. tools/backtest-ulf.mjs has the test over every night since 2013.
import { fetchBytes } from './history-layer.js';
import { wrapLon } from './wrap.js';
import { escapeHtml } from '../util.js';

const DAY = 86400e3, DAYS = 120;
const fmt = (t) => new Date(t).toISOString().slice(5, 10).replace(/^(\d\d)-(\d\d)/, (_, m, d) => `${+d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`);

export class UlfLayer {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.group = L.featureGroup();
    this.shown = false;
    this.code = null;
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    if (!on) { this.group.remove(); return; }
    this.group.addTo(this.map);
    this.update();
  }

  async update() {
    const u = this.ui;
    if (!this.h.manifest?.ulf) { u.status.textContent = 'Not published yet: it appears after the next daily update of the historical data (it needs the USGS magnetometers to be up).'; return; }
    try {
      if (!this.data) this.data = JSON.parse(new TextDecoder().decode(await fetchBytes(`${this.h.base}daily/${this.h.manifest.day}/ulf.json.gz`)));
    } catch { u.status.textContent = "The ULF record couldn't be loaded right now."; return; }
    if (!this.shown) return;
    const st = this.data.stations;
    // start on the station with the most recent anomalous night
    if (!this.code) this.code = [...st].sort((a, b) => lastAnomaly(b) - lastAnomaly(a))[0]?.code;
    u.tabs.replaceChildren(...st.map(s => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ulf-tab'; b.dataset.code = s.code;
      b.innerHTML = `${escapeHtml(s.code)}${s.anomalies ? ` <b>${s.anomalies}</b>` : ''}`;
      b.title = `${s.name}: ${s.anomalies} anomalous night${s.anomalies === 1 ? '' : 's'} in the past ${DAYS}`;
      b.addEventListener('click', () => this.select(s.code, false));
      return b;
    }));
    this.draw();
    this.select(this.code, false);
  }

  draw() {
    this.group.clearLayers();
    const R = this.data.settings?.R_KM || 150;
    for (const s of this.data.stations) {
      const lon = wrapLon(s.lon), color = s.anomalies ? '#f59e0b' : '#94a3b8';
      L.circle([s.lat, lon], { radius: R * 1000, color, weight: 1, dashArray: '4 4', fillColor: color, fillOpacity: 0.06, interactive: false }).addTo(this.group);
      L.marker([s.lat, lon], {
        title: s.name, riseOnHover: true, zIndexOffset: 1000,
        icon: L.divIcon({ className: 'ms-icon', iconSize: [30, 20], iconAnchor: [15, 10], html: `<span style="border-color:${color}">${escapeHtml(s.code)}${s.anomalies ? `<b>${s.anomalies}</b>` : ''}</span>` })
      }).on('click', () => this.select(s.code, false)).addTo(this.group);
    }
  }

  select(code, pan) {
    const s0 = this.data?.stations.find(x => x.code === code); if (!s0) return;
    // the file keeps 75 more nights as the baseline for scoring; the view shows the past DAYS
    const end = s0.nights[s0.nights.length - 1]?.[0] ?? 0, cut = end - (DAYS - 1) * DAY;
    const s = { ...s0, nights: s0.nights.filter(n => n[0] >= cut), quakes: s0.quakes.filter(q => q[0] >= cut) };
    this.code = code;
    this.ui.tabs.querySelectorAll('.ulf-tab').forEach(b => b.classList.toggle('active', b.dataset.code === code));
    if (pan) this.map.setView([s.lat, wrapLon(s.lon)], Math.max(this.map.getZoom(), 5));
    const set = this.data.settings, n = s.nights.filter(x => x[1]), scored = n.filter(x => x[5] !== null);
    const an = scored.filter(x => x[6]), lastNight = n[n.length - 1];
    const follow = an.map(x => {
      const q = s.quakes.find(k => k[0] >= x[0] + DAY && k[0] < x[0] + (set.AFTER_D + 1) * DAY);
      const waiting = x[0] + (set.AFTER_D + 1) * DAY > Date.now();
      return `${fmt(x[0])}${q ? ` → M${q[1].toFixed(1)} ${Math.round((q[0] - x[0]) / DAY)} days later` : waiting ? ' → waiting' : ' → no quake'}`;
    });
    this.ui.status.innerHTML = `<b>${escapeHtml(s.name)}</b>: ${scored.length} of the past ${Math.round((s.nights[s.nights.length - 1][0] - s.nights[0][0]) / DAY) + 1} nights could be scored (storms and gaps in the data are left out), ` +
      `${an.length} anomalous${lastNight ? `; latest night ${fmt(lastNight[0])}` : ''}. ` +
      (follow.length ? `Anomalous nights and what followed within ${set.R_KM} km: ${escapeHtml(follow.slice(-6).join('; '))}.` : '') +
      ` M${set.MIN_MAG}+ quakes within ${set.R_KM} km in this time: ${s.quakes.length ? s.quakes.map(q => `M${q[1].toFixed(1)} on ${fmt(q[0])}`).join(', ') : 'none'}.`;
    this.chart(s);
  }

  // the past nights' scores as an SVG: the 2-sigma line, anomalous nights in orange, quakes as red marks at the bottom
  chart(s) {
    const set = this.data.settings, W = 340, Hh = 110, top = 6, bottom = 92;
    const t0 = s.nights[0]?.[0] ?? Date.now(), t1 = Math.max(t0 + DAY, s.nights[s.nights.length - 1]?.[0] ?? Date.now());
    const pts = s.nights.filter(x => x[1] && x[5] !== null && x[5] !== undefined);
    const lo = Math.min(-3, ...pts.map(x => x[5])), hi = Math.max(4, ...pts.map(x => x[5]));
    const X = (t) => 4 + (W - 8) * (t - t0) / (t1 - t0), Y = (v) => top + (bottom - top) * (hi - v) / (hi - lo);
    const line = pts.map((x, i) => `${i ? 'L' : 'M'}${X(x[0]).toFixed(1)},${Y(x[5]).toFixed(1)}`).join('');
    const dots = pts.filter(x => x[6]).map(x => `<circle cx="${X(x[0]).toFixed(1)}" cy="${Y(x[5]).toFixed(1)}" r="3" fill="#f59e0b"><title>${fmt(x[0])}: ${x[5].toFixed(1)} sigma</title></circle>`).join('');
    const quakes = s.quakes.filter(q => q[0] >= t0).map(q => `<g><line x1="${X(q[0]).toFixed(1)}" x2="${X(q[0]).toFixed(1)}" y1="${bottom}" y2="${bottom + 9}" stroke="#ef4444" stroke-width="2"/><text x="${X(q[0]).toFixed(1)}" y="${Hh - 1}" fill="#fca5a5" font-size="8" text-anchor="middle">M${q[1].toFixed(1)}</text><title>M${q[1].toFixed(1)} on ${fmt(q[0])}</title></g>`).join('');
    const months = []; for (let d = new Date(t0); d.getTime() <= t1; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) { const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); if (t <= t1) months.push(t); }
    this.ui.chart.innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" class="ulf-svg" role="img" aria-label="${escapeHtml(s.name)}: each night's ULF score">
      ${months.map(t => `<line x1="${X(t)}" x2="${X(t)}" y1="${top}" y2="${bottom}" stroke="#334155" stroke-width="0.5"/><text x="${X(t) + 2}" y="${top + 7}" fill="#64748b" font-size="7">${fmt(t).split(' ')[1]}</text>`).join('')}
      <line x1="4" x2="${W - 4}" y1="${Y(0)}" y2="${Y(0)}" stroke="#475569" stroke-width="0.5"/>
      <line x1="4" x2="${W - 4}" y1="${Y(set.SIGMA)}" y2="${Y(set.SIGMA)}" stroke="#f59e0b" stroke-width="0.8" stroke-dasharray="3 3"/>
      <text x="${W - 4}" y="${Y(set.SIGMA) - 2}" fill="#f59e0b" font-size="7" text-anchor="end">anomaly line (+${set.SIGMA} sigma)</text>
      <path d="${line}" fill="none" stroke="#2dd4bf" stroke-width="1.2"/>${dots}
      <line x1="4" x2="${W - 4}" y1="${bottom}" y2="${bottom}" stroke="#475569" stroke-width="0.5"/>${quakes}</svg>`;
  }
}
const lastAnomaly = (s) => { const a = s.nights.filter(n => n[6] && n[0] > s.nights[s.nights.length - 1][0] - DAYS * DAY); return a.length ? a[a.length - 1][0] : 0; };
