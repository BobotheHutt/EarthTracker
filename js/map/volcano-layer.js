import { wrapLon, track } from './wrap.js';
import { escapeHtml } from '../util.js';

// Volcano markers are small triangles so they read differently from the round quake dots.
//   erupting / elevated layer: orange triangle = erupting (Smithsonian), yellow / orange / red = the observatory's alert colour
//   (USGS, GeoNet, JMA or PVMBG; JMA and PVMBG levels are given the nearest aviation colour)
//   background layer (optional): small grey triangles for every Holocene volcano
const COLORS = { GREEN: '#22c55e', YELLOW: '#eab308', ORANGE: '#f97316', RED: '#ef4444' };
const ERUPTING = '#fb923c';

const icon = (color, size, bold) => L.divIcon({
  className: 'volcano-icon', iconSize: [size, size], iconAnchor: [size / 2, size * 0.8], popupAnchor: [0, -size * 0.7],
  html: `<svg viewBox="0 0 20 20" width="${size}" height="${size}"><path d="M10 2 18 17H2Z" fill="${color}" fill-opacity="${bold ? 0.9 : 0.6}" stroke="${bold ? '#0f172a' : '#475569'}" stroke-width="${bold ? 1.6 : 1}" stroke-linejoin="round"/></svg>`
});

const gvpLink = (id) => `https://volcano.si.edu/volcano.cfm?vn=${encodeURIComponent(id)}`;
const fmtYear = (y) => (y === null || y === undefined || y === '' ? 'unknown' : y < 0 ? `${-y} BCE` : String(y));

function cardHtml(v, usgs, erupt) {
  const lines = [];
  const agency = usgs?.agency || 'USGS';
  if (usgs) lines.push(`<div class="buoy-status ${usgs.color === 'RED' ? 'alert' : usgs.color === 'GREEN' ? 'unknown' : 'watch'}"><span class="dot" style="background:${COLORS[usgs.color] || '#eab308'}"></span>${agency}${/^level /i.test(usgs.level || '') ? ': ' : ' alert level: '}${escapeHtml(usgs.level || usgs.color)} (${escapeHtml((usgs.color || '').toLowerCase())})</div>
    <div class="buoy-detail">${usgs.activity ? escapeHtml(usgs.activity) + ' · ' : ''}${escapeHtml(usgs.observatory || agency)}${usgs.sent ? ` · notice ${escapeHtml(String(usgs.sent).slice(0, 16))} UTC` : ''}</div>`);
  if (erupt) lines.push(`<div class="buoy-status watch"><span class="dot" style="background:${ERUPTING}"></span>Erupting since ${escapeHtml(erupt.start || 'unknown')}</div>
    <div class="buoy-detail">Per the Smithsonian Global Volcanism Program${erupt.vei !== null && erupt.vei !== undefined ? `, largest explosivity so far: VEI ${erupt.vei}` : ''}.</div>`);
  if (!usgs && !erupt) lines.push(`<div class="buoy-status unknown"><span class="dot"></span>No current activity reported</div>`);
  const links = [`<a class="quake-card-link" href="${gvpLink(v.id)}" target="_blank" rel="noopener noreferrer">Smithsonian volcano page ↗</a>`];
  if (usgs && typeof usgs.url === 'string' && usgs.url.startsWith('https://')) links.unshift(`<a class="quake-card-link" href="${escapeHtml(usgs.url)}" target="_blank" rel="noopener noreferrer">Latest ${agency} ${agency === 'USGS' ? 'notice' : 'update'} ↗</a>`);
  return `<div class="quake-card buoy-card volcano-card">
    <div class="buoy-title">🌋 ${escapeHtml(v.name)}</div>
    <div class="buoy-sub">${escapeHtml([v.country, v.region].filter(Boolean).join(' · '))}</div>
    ${lines.join('')}
    <div class="inspector-grid">
      <div class="inspector-cell"><span>Type</span><strong>${escapeHtml(v.type || 'n/a')}</strong></div>
      <div class="inspector-cell"><span>Last known eruption</span><strong>${erupt ? 'now' : escapeHtml(fmtYear(v.last))}</strong></div>
    </div>
    <div class="buoy-foot">Alert levels come from the observatory that watches the volcano: USGS (US), GeoNet (New Zealand), JMA (Japan) and PVMBG (Indonesia). Other countries' levels aren't on this map yet. For hazards near you, follow your local authorities.</div>
    ${links.join('')}
  </div>`;
}

function add(layer, v, usgs, erupt, size, color, bold) {
  const m = track(L.marker([v.lat, wrapLon(v.lon)], { icon: icon(color, size, bold), pane: 'volcanoes', title: v.name, riseOnHover: true }), v.lon);
  m.bindPopup(() => cardHtml(v, usgs, erupt), { maxWidth: 320, minWidth: 260, maxHeight: 520, className: 'quake-popup buoy-popup', autoPanPaddingTopLeft: [50, 75], autoPanPaddingBottomRight: [20, 60] });
  m.addTo(layer);
}

export function renderVolcanoes(activeLayer, allLayer, data) {
  activeLayer.clearLayers(); allLayer.clearLayers();
  if (!data) return;
  const usgsById = new Map(data.elevated.map(e => [Number(e.id), e]));
  const shown = new Set();
  data.elevated.forEach(e => { shown.add(Number(e.id)); const erupt = data.ongoing.find(o => Number(o.id) === Number(e.id)); add(activeLayer, e, e, erupt, 22, COLORS[e.color] || '#eab308', true); });
  data.ongoing.forEach(o => { if (!shown.has(Number(o.id))) { shown.add(Number(o.id)); add(activeLayer, o, usgsById.get(Number(o.id)), o, 20, ERUPTING, true); } });
  data.all.forEach(v => { if (!shown.has(Number(v.id))) { const c = data.calm?.get(Number(v.id)); add(allLayer, v, c ? { ...c, level: 'LEVEL 0' } : null, null, 11, '#94a3b8', false); } });
}
