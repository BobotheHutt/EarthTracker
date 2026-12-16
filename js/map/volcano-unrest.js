// Research view "Volcano unrest": every volcano with an M4+ quake within 30 km in the past 14 days, marked by how
// unusual that is for that volcano (js/analysis/volcano-unrest.js has the method and what the backtest found).
// The daily file (daily/<day>/unrest.json.gz, tools/build-history.mjs) has every volcano's normal and the past 14 days'
// quakes; quakes USGS has listed since then come from the live feed, so a new one shows within a minute.
import { UNREST, quakeGrid, near, unrestScore, unrestLevel } from '../analysis/volcano-unrest.js';
import { dotColorHex } from '../analysis/history-codec.js';
import { fetchBytes } from './history-layer.js';
import { wrapLon } from './wrap.js';
import { escapeHtml } from '../util.js';

const DAY = 86400e3;
export const LEVELS = [
  // "followed": how often an eruption started within 14 days in the backtest, per 1,000 (normally about 1 per 1,000);
  // "quiet": the same at volcanoes with no eruption in the past 10 years (normally about 1 per 4,000)
  { name: 'Usual for this volcano', color: '#2c7bb6', followed: 2, quiet: 1.3 },
  { name: 'Unusual for this volcano', color: '#fdae61', followed: 3, quiet: 2 },
  { name: 'Very unusual for this volcano', color: '#d7191c', followed: 5, quiet: 4 }
];
const chance = (s) => (s >= 6 ? 'less than 1 in a million' : `about 1 in ${Number((10 ** s).toPrecision(1)).toLocaleString()}`);
const every = (normal) => {   // a normal per 14 days as "one every ..."
  const y = UNREST.DAYS / 365.25 / normal;
  return y >= 100 ? 'less than one a century' : y >= 1.5 ? `about one every ${Math.round(y)} years` : y >= 0.25 ? `about one every ${Math.round(y * 12)} months`
    : normal < 1 ? `about one every ${Math.max(2, Math.round(y * 52))} weeks` : `about ${Math.round(normal)}`;
};
const fmtYear = (y) => (y === null || y === undefined || y === '' ? 'unknown' : y < 0 ? `${-y} BCE` : String(y));
const triangle = (color, size) => L.divIcon({
  className: 'volcano-icon unrest-icon', iconSize: [size, size], iconAnchor: [size / 2, size * 0.8], popupAnchor: [0, -size * 0.7],
  html: `<svg viewBox="0 0 20 20" width="${size}" height="${size}"><path d="M10 2 18 17H2Z" fill="${color}" fill-opacity="0.95" stroke="#f8fafc" stroke-width="1.6" stroke-linejoin="round"/></svg>`
});

export class VolcanoUnrest {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.group = L.layerGroup();
    this.shown = false;
    this.markers = new Map();
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    clearInterval(this.timer); this.timer = null;
    if (!on) { this.group.remove(); return; }
    this.group.addTo(this.map);
    this.update();
    this.timer = setInterval(() => this.update(), 60e3);   // new quakes from the live feed
  }

  async load() {
    if (!this.data) {
      const m = this.h.manifest;
      this.data = fetchBytes(`${this.h.base}daily/${m.day}/unrest.json.gz`).then(b => JSON.parse(new TextDecoder().decode(b)));
      this.data.catch(() => { this.data = null; });
    }
    return this.data;
  }

  // the counting quakes of the past 14 days: the daily file's, then USGS's newer ones from the live feed
  recent(d, now) {
    const from = now - UNREST.DAYS * DAY;
    const out = d.recent.filter(r => r[0] >= from).map(([time, lat, lon, depth, mag]) => ({ time, lat, lon, depth, mag }));
    const last = d.recent.length ? d.recent[d.recent.length - 1][0] : d.built - DAY;
    for (const q of this.h.sm.heatQuakes || []) {
      const mag = q.cats?.USGS ?? (q.source === 'USGS' ? q.mag : null);
      if (mag === null || q.time <= last || q.time < from || q.time > now || q.type && q.type !== 'earthquake') continue;
      const e = { time: q.time, lat: q.lat, lon: q.lon, depth: Number.isFinite(q.depth) ? q.depth : 10, mag, live: true };
      if (e.mag >= UNREST.MIN_MAG && e.depth <= UNREST.MAX_DEPTH) out.push(e);
    }
    return out;
  }

  async update() {
    const u = this.ui;
    let d;
    if (!this.h.manifest?.unrest) { u.status.textContent = 'Not published yet: it appears after the next daily update of the historical data.'; return; }
    try { d = await this.load(); } catch { u.status.textContent = "The volcano data couldn't be loaded right now."; return; }
    if (!this.shown) return;
    const now = Date.now(), grid = quakeGrid(this.recent(d, now));
    const hits = [];
    for (const [id, name, lat, lon, normal, country, last] of d.list) {
      const qs = near(grid, lat, lon, UNREST.R_KM);
      if (!qs.length) continue;
      const score = unrestScore(qs.length, normal);
      hits.push({ id, name, lat, lon, normal, country, last, qs: qs.sort((a, b) => b.q.time - a.q.time), score, level: unrestLevel(score) });
    }
    hits.sort((a, b) => b.score - a.score);
    this.hits = hits;
    this.draw(hits);
    const n2 = hits.filter(h => h.level === 2).length, n1 = hits.filter(h => h.level === 1).length;
    u.status.textContent = hits.length
      ? `${hits.length} volcano${hits.length > 1 ? 'es' : ''} with an M4+ quake within ${UNREST.R_KM} km in the past ${UNREST.DAYS} days` +
        (n1 + n2 ? `; ${n2 ? `${n2} very unusual` : ''}${n2 && n1 ? ', ' : ''}${n1 ? `${n1} unusual` : ''} for that volcano.` : ', all usual for that volcano.')
      : `No volcano has had an M4+ quake within ${UNREST.R_KM} km in the past ${UNREST.DAYS} days.`;
    u.list.replaceChildren(...hits.slice(0, 30).map(h => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'vu-item';
      b.innerHTML = `<span class="vu-tri" style="color:${LEVELS[h.level].color}">▲</span> <strong>${escapeHtml(h.name)}</strong>` +
        `<span class="vu-sub">${escapeHtml(h.country)} · ${h.qs.length} quake${h.qs.length > 1 ? 's' : ''}${h.level ? ' · ' + chance(h.score) : ''}</span>`;
      b.addEventListener('click', () => this.open(h.id));
      return b;
    }));
  }

  draw(hits) {
    this.group.clearLayers(); this.markers.clear();
    for (const h of [...hits].reverse()) {   // the most unusual on top
      const c = LEVELS[h.level].color, lon = wrapLon(h.lon);
      L.circle([h.lat, lon], { radius: UNREST.R_KM * 1000, color: c, weight: 1, dashArray: '4 4', fillColor: c, fillOpacity: 0.08, interactive: false }).addTo(this.group);
      for (const { q } of h.qs) {
        L.circleMarker([q.lat, lon + (q.lon - h.lon)], { radius: 4, color: dotColorHex(q.mag), weight: 1, fillColor: dotColorHex(q.mag), fillOpacity: 0.7, interactive: false }).addTo(this.group);
      }
      const m = L.marker([h.lat, lon], { icon: triangle(c, h.level ? 20 : 16), title: h.name, riseOnHover: true, zIndexOffset: 1000 + h.level * 100 })
        .bindPopup(() => this.card(h), { maxWidth: 320, minWidth: 260, maxHeight: 520, className: 'quake-popup buoy-popup', autoPanPaddingTopLeft: [50, 75], autoPanPaddingBottomRight: [20, 60] });
      // the Research panel folds away when a card opens, and the card keeps clear of what is left of it
      // (and scrolls when the map is too short for it, as on a phone)
      m.on('popupopen', (e) => {
        const top = this.ui.onCard?.(); if (!top) return;
        const o = e.popup.options;
        o.autoPanPaddingTopLeft = [50, top];
        o.maxHeight = Math.min(520, Math.max(140, this.map.getSize().y - top - 50));
        o.maxWidth = Math.min(320, this.map.getSize().x - 90); o.minWidth = Math.min(260, o.maxWidth);
        e.popup.update();
      });
      m.addTo(this.group);
      this.markers.set(h.id, m);
    }
  }

  open(id) {
    const m = this.markers.get(id); if (!m) return;
    this.map.setView(m.getLatLng(), Math.max(this.map.getZoom(), 7));
    m.openPopup();
  }

  // the card: what was counted, against what, and what the observatories say
  card(h) {
    const L0 = LEVELS[h.level], n = h.qs.length;
    const vd = this.h.sm.volcanoData, alert = vd?.elevated?.find(e => Number(e.id) === Number(h.id)), erupting = vd?.ongoing?.find(o => Number(o.id) === Number(h.id));
    const official = alert ? `${escapeHtml(alert.agency || 'USGS')}: ${escapeHtml(alert.level || alert.color)}${alert.color ? ` (${escapeHtml(alert.color.toLowerCase())})` : ''}`
      : erupting ? `Erupting since ${escapeHtml(erupting.start || 'unknown')} (Smithsonian)`
      : vd ? 'No raised alert on this map' : 'Not loaded';
    const quiet = typeof h.last === 'number' && h.last <= new Date().getUTCFullYear() - UNREST.QUIET_YEARS;
    const list = h.qs.slice(0, 6).map(({ q, d }) => `<li>M${q.mag.toFixed(1)} · ${new Date(q.time).toISOString().slice(0, 10)} · ${Math.round(d)} km away · ${Math.round(q.depth)} km deep${q.live ? ' · live' : ''}</li>`).join('');
    return `<div class="quake-card buoy-card volcano-card">
      <div class="buoy-title">🌋 ${escapeHtml(h.name)}</div>
      <div class="buoy-sub">${escapeHtml(h.country)} · Volcano unrest (Research)</div>
      <div class="buoy-status watch"><span class="dot" style="background:${L0.color}"></span>${L0.name}</div>
      <div class="buoy-detail">${n} M4+ quake${n > 1 ? 's' : ''} within ${UNREST.R_KM} km in the past ${UNREST.DAYS} days, where ${UNREST.DAYS} days normally bring ${every(h.normal)}. The chance of that many by luck: ${chance(h.score)}.</div>
      <ul class="vu-quakes">${list}</ul>
      <div class="inspector-grid">
        <div class="inspector-cell"><span>Last known eruption</span><strong>${erupting ? 'now' : escapeHtml(fmtYear(h.last))}</strong></div>
        <div class="inspector-cell"><span>Official alert</span><strong>${official}</strong></div>
      </div>
      <div class="buoy-foot">${erupting ? `It is erupting already, and quakes are part of that; the backtest looked only at volcanoes that weren't erupting.` : `In the record since 1980, an eruption started within ${UNREST.DAYS} days ${quiet ? `at volcanoes quiet for 10 years, like this one, about ${L0.quiet} times in 1,000 after this (normally about 1 in 4,000)` : `about ${L0.followed} times in 1,000 after this (normally about 1 in 1,000)`}. So almost always nothing follows. Most eruptions are preceded by small quakes that only local networks record; follow the observatory's alert level.`}</div>
      <a class="quake-card-link" href="https://volcano.si.edu/volcano.cfm?vn=${encodeURIComponent(h.id)}" target="_blank" rel="noopener noreferrer">Smithsonian volcano page ↗</a>
    </div>`;
  }
}
