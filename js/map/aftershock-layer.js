// Research view "Aftershock forecasts": the official USGS aftershock forecasts, and how the first one issued for each quake
// turned out. Every quake with a forecast since 2018 from the daily file daily/<day>/oaf.json.gz (tools/oaf-fetch.mjs,
// scored by js/analysis/aftershock-forecast.js), plus any newer ones from USGS's live list; clicking one reads its latest
// forecast from USGS (js/info/aftershock-card.js).
import { fetchBytes } from './history-layer.js';
import { wrapLon } from './wrap.js';
import { escapeHtml, magColor } from '../util.js';
import { forecastSlot, latestForecast, pct } from '../info/aftershock-card.js';

const DAY = 86400e3;
const LIST = 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&producttype=oaf&orderby=time';
const when = (t) => { const d = (Date.now() - t) / DAY; return d < 1 ? `${Math.max(1, Math.round(d * 24))} h ago` : d < 60 ? `${Math.round(d)} days ago` : new Date(t).toISOString().slice(0, 10); };
const GROUP_LABELS = ['<2%', '2–10%', '10–30%', '30–70%', '70–98%', '>98%'];

// how the first forecast turned out, per finished window: "M4+: said 12%, 0 happened"
function firstHtml(e) {
  const f = e.f, lag = Math.max(1, Math.round((f.created - e.time) / 60e3));
  const said = `First forecast: issued ${lag < 120 ? `${lag} min` : `${Math.round(lag / 60)} h`} after the quake${f.model === 'generic' ? ', from past sequences in the region' : f.model === 'ETAS' ? ' (ETAS model)' : ', fitted to this sequence'}.`;
  if (!e.counts) return `<div class="hist-sum">${said} Its first window hasn't ended yet, so there is nothing to score.</div>`;
  const rows = [];
  f.windows.forEach((w, wi) => {
    const c = e.counts[wi]; if (!c) return;
    const cells = w.bins.map(([m, p], bi) => (c[bi] == null ? '' : `<span class="oaf-cell${c[bi] ? ' oaf-hit' : ''}">M${m}+ ${pct(p)} → ${c[bi]}</span>`)).filter(Boolean);
    if (cells.length) rows.push(`<div class="oaf-row"><b>${escapeHtml(w.label)}</b> ${cells.join(' ')}</div>`);
  });
  return `<div class="hist-sum">${said} Chance it gave → aftershocks that came, for the sizes USGS's catalogue records fully there (M${f.mc}+):</div>${rows.join('')}`;
}

export class AftershockLayer {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.group = L.featureGroup();
    this.shown = false;
    this.markers = new Map();
    this.ring = null;
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    clearInterval(this.timer); this.timer = null;
    if (!on) { this.group.remove(); this.ring?.remove(); return; }
    this.group.addTo(this.map);
    this.update();
    this.timer = setInterval(() => this.live().then(() => this.shown && this.draw()), 10 * 60e3);   // new forecasts
  }

  async update() {
    const u = this.ui;
    if (!this.h.manifest?.oaf) { u.status.textContent = 'Not published yet: it appears after the next daily update of the historical data.'; }
    else if (!this.data) {
      try { this.data = JSON.parse(new TextDecoder().decode(await fetchBytes(`${this.h.base}daily/${this.h.manifest.day}/oaf.json.gz`))); }
      catch { u.status.textContent = "The forecast record couldn't be loaded right now."; }
    }
    await this.live();
    if (!this.shown) return;
    this.draw();
    this.panel();
  }

  // quakes USGS has issued a forecast for since the daily file was made
  async live() {
    const from = this.data ? this.data.built - 2 * DAY : Date.now() - 60 * DAY;
    try {
      const r = await fetch(`${LIST}&starttime=${new Date(from).toISOString().slice(0, 19)}`);
      if (!r.ok) return;
      const j = await r.json();
      this.recent = j.features.map(f => ({ id: f.id, time: f.properties.time, mag: f.properties.mag, place: f.properties.place, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], f: null, counts: null }));
    } catch { /* the daily file alone */ }
  }

  events() {
    const byId = new Map((this.data?.events || []).map(e => [e.id, e]));
    for (const e of this.recent || []) if (!byId.has(e.id)) byId.set(e.id, e);
    return [...byId.values()].sort((a, b) => b.time - a.time);
  }

  panel() {
    const u = this.ui, ev = this.events(), now = Date.now(), month = ev.filter(e => now - e.time < 30 * DAY).length;
    if (!ev.length) return;
    const s = this.data?.score;
    u.status.textContent = `${ev.length} quakes since 2019, ${month} in the past 30 days.` +
      (s ? ` Their first forecasts, scored so far: ${Math.round(s.all.said)} aftershock outcomes expected, ${s.all.hit} happened (California ${Math.round(s.california.said)} and ${s.california.hit}).` : '');
    u.list.replaceChildren(...ev.slice(0, 40).map(e => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'vu-item';
      b.innerHTML = `<strong style="color:${magColor(e.mag)}">M${e.mag.toFixed(1)}</strong> <span class="vu-sub">${escapeHtml(e.place || '')} · ${when(e.time)}</span>`;
      b.addEventListener('click', () => this.open(e.id));
      return b;
    }));
    if (s && u.charts) {
      const bar = (h, cls, t) => `<i class="${cls}" style="height:${Math.max(1, 48 * h).toFixed(1)}px" title="${t}"></i>`;
      u.charts.innerHTML = `<div class="td-chart"><div class="td-ct">When the first forecast said… (${s.all.n.toLocaleString()} outcomes from ${this.data.events.filter(e => e.counts).length} quakes)</div>
        <div class="td-bars oaf-bars">${s.all.groups.map((g, i) => `<div class="td-bar oaf-pair">${g.n ? `<div>${bar(g.said, 'oaf-said', `said ${(100 * g.said).toFixed(1)}% on average`)}${bar(g.hit / g.n, 'oaf-did', `happened ${(100 * g.hit / g.n).toFixed(1)}% of ${g.n}`)}</div>` : '<div></div>'}<span>${GROUP_LABELS[i]}</span></div>`).join('')}</div>
        <div class="research-legend gap-legend"><span><i style="background:#64748b"></i>said</span><span><i style="background:#2dd4bf"></i>happened</span></div></div>`;
    }
  }

  draw() {
    this.group.clearLayers(); this.markers.clear();
    const now = Date.now();
    for (const e of this.events()) {
      const age = now - e.time, color = age < 7 * DAY ? '#f59e0b' : age < 90 * DAY ? '#a78bfa' : '#64748b';
      const m = L.circleMarker([e.lat, wrapLon(e.lon)], { radius: Math.max(4, 2.2 * e.mag - 5), color: '#0f172a', weight: 1, fillColor: color, fillOpacity: 0.9, bubblingMouseEvents: false })
        .bindPopup(() => this.card(e), { maxWidth: 340, minWidth: 260, className: 'quake-popup hist-popup', autoPanPaddingTopLeft: [50, this.ui.panelBottom?.() || 75] });
      m.on('popupopen', (ev) => {
        const r = e.f?.region;
        this.ring?.remove();
        this.ring = L.circle([r?.lat ?? e.lat, wrapLon(r?.lon ?? e.lon)], { radius: (r?.r || 10) * 1000, color: '#f59e0b', weight: 1.5, dashArray: '5 4', fill: false, interactive: false }).addTo(this.map);
        // the card's forecast slot is filled by the map's popup handler (map-core.js); here only the circle follows it
        const ring = this.ring;
        latestForecast(e.id).then(d => { if (d && this.ring === ring) ring.setLatLng([d.f.region.lat, wrapLon(d.f.region.lon)]).setRadius(d.f.region.r * 1000); }).catch(() => {});
      });
      m.on('popupclose', () => { this.ring?.remove(); this.ring = null; });
      m.addTo(this.group);
      this.markers.set(e.id, m);
    }
  }

  open(id) {
    const m = this.markers.get(id); if (!m) return;
    this.map.setView(m.getLatLng(), Math.max(this.map.getZoom(), 7));
    m.openPopup();
  }

  card(e) {
    const utc = new Date(e.time).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    return `<div class="hist-card"><div class="hist-card-title"><span style="color:${magColor(e.mag)}">M${e.mag.toFixed(1)}</span> ${escapeHtml(e.place || '')}</div>
      <div class="hist-sum hist-muted">${utc} · ${when(e.time)}</div>
      ${forecastSlot(e.id)}
      ${e.f ? firstHtml(e) : '<div class="hist-sum hist-muted">New: its first forecast is scored from the next daily update.</div>'}</div>`;
  }
}
