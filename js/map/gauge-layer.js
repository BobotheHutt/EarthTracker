import { wrapLon, track } from './wrap.js';
import { escapeHtml } from '../util.js';
import { waveAt } from '../analysis/tsunami-amplitude.js';
import { distanceKm } from '../worker/regions.js';

// Coastal sea-level gauge dots.
//   red = tsunami-sized waves that match a big quake's predicted arrival   yellow = unusual sea level for that gauge
//   green = normal (same colours as the DART buoys)   grey = reports too slowly to check, or no recent data
const LOOK = {
  t: { color: '#ef4444', r: 9, op: 0.9, label: 'Tsunami-like waves, matching the predicted arrival', cls: 'alert' },
  u: { color: '#eab308', r: 7, op: 0.85, label: 'Unusual sea level for this gauge', cls: 'watch' },
  n: { color: '#4ade80', r: 3.5, op: 0.75, label: 'Normal', cls: '' },
  r: { color: '#94a3b8', r: 3, op: 0.55, label: 'Reports too slowly to check for tsunamis', cls: 'unknown' },
  x: { color: '#64748b', r: 2.5, op: 0.3, label: 'No recent data', cls: 'unknown' }
};

const ago = (ms) => {
  if (!ms) return 'unknown';
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  return m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const utc = (ms) => new Date(ms).toISOString().slice(11, 16) + ' UTC';

function spark(ser) {
  const v = ser.map(x => (Number.isFinite(x) ? x : null)), ok = v.filter(x => x !== null);
  if (ok.length < 10) return '';
  const lo = Math.min(...ok), hi = Math.max(...ok), span = Math.max(1, hi - lo), W = 240, H = 44;
  const pts = v.map((x, i) => (x === null ? null : `${(i / (v.length - 1) * W).toFixed(1)},${(H - 3 - (x - lo) / span * (H - 6)).toFixed(1)}`)).filter(Boolean).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-label="Sea level after removing the tide, last 6 hours"><polyline points="${pts}" fill="none" stroke="#38bdf8" stroke-width="1.5"/></svg>
    <div class="buoy-detail">Sea level with the tide removed, about the last 6 hours (up to 1 hour ago). The scale spans ${Math.round(span)} cm.</div>`;
}

const cmText = (v) => (v >= 100 ? `${(v / 100).toFixed(1)} m` : `${Math.round(v)} cm`);

// What our rough size guess says for this gauge and quake, against what the gauge has actually shown so far.
function expectedLine(s, q, etaHours) {
  if (!Number.isFinite(q.lat) || !Number.isFinite(q.lon) || !Number.isFinite(q.mag)) return '';
  const km = distanceKm(q.lat, q.lon, s.lat, s.lon), w = waveAt(q.mag, km);
  const head = `Rough expected size here: ${cmText(w.lo)} to ${cmText(w.hi)} crest to trough (${Math.round(km).toLocaleString('en-US')} km from the quake).`;
  const due = q.time + etaHours * 3600000 * 0.9;
  if (Date.now() < due || !Number.isFinite(q.time)) return `<div class="buoy-detail">${head} Not due yet, so there is nothing to compare.</div>`;
  const seen = s.ev ? s.ev.h : s.pk;
  if (seen === null || seen === undefined) return `<div class="buoy-detail">${head}</div>`;
  const verdict = seen < w.lo ? 'below that range so far' : seen > w.hi ? 'above that range' : 'inside that range';
  return `<div class="buoy-detail">${head} Seen so far: a <b>${seen} cm</b> swing, ${verdict}.${s.s === 'n' ? ' (Readings are about an hour behind, and the biggest wave can come hours after the first.)' : ''}</div>`;
}

function cardHtml(s, quakes) {
  const look = LOOK[s.s] || LOOK.x, lines = [];
  lines.push(`<div class="buoy-status ${look.cls}"><span class="dot" style="background:${look.color}"></span>${escapeHtml(look.label)}</div>`);
  if (s.s === 't' || s.s === 'u') {
    const e = s.ev;
    if (e) lines.push(`<div class="buoy-detail">Biggest swing about <b>${e.h} cm</b> (${e.w === 1 ? 'one big wave' : `${e.w} big waves`}), peaking around ${utc(e.t)}. This gauge's alarm level is ${s.th} cm.</div>`);
    if (s.s === 't') lines.push('<div class="buoy-detail">Neighbouring gauges saw it at about the same time, and it arrived no earlier than the sea-route model allows.</div>');
    else lines.push('<div class="buoy-detail">Several nearby gauges moved together, but there is no big quake in play that explains it: it could be a storm surge or a local effect.</div>');
    if (s.ser) lines.push(spark(s.ser));
  } else if (s.s === 'n') {
    lines.push(`<div class="buoy-detail">Biggest swing in the last 3 hours: ${s.pk ?? 0} cm. Alarm level for this gauge: ${s.th} cm (its usual wobble is about ${s.sg} cm).</div>`);
  } else if (s.s === 'r') {
    lines.push(`<div class="buoy-detail">This gauge reports about every ${s.r} minutes, too slowly to catch a typical tsunami wave, so we only show that it is alive.</div>`);
  } else if (s.glitch) {
    lines.push('<div class="buoy-detail">Its readings look faulty right now, so they are ignored.</div>');
  }
  if (Array.isArray(s.eta)) s.eta.forEach((h, i) => {
    const q = quakes[i]; if (q && h !== null && h !== undefined) lines.push(`<div class="buoy-detail">A wave from the M${Number(q.mag).toFixed(1)} quake (${escapeHtml(q.place || 'recent')}) would reach this coast in about ${h < 1 ? Math.round(h * 60) + ' min' : h.toFixed(1) + ' h'} by sea route.</div>${expectedLine(s, q, h)}`);
  });
  const link = `https://www.ioc-sealevelmonitoring.org/station.php?code=${encodeURIComponent(s.c)}`;
  return `<div class="quake-card buoy-card">
    <div class="buoy-title">🌊 ${escapeHtml(s.n)}</div>
    <div class="buoy-sub">${escapeHtml(s.cc || '')}${s.t ? ` · latest reading ${ago(s.t)}` : ''}</div>
    ${lines.join('')}
    <div class="buoy-foot">Raw, unverified readings from the IOC Sea Level Station Monitoring Facility. Our wave check is an experiment, not a warning: for tsunami warnings follow your national tsunami warning centre.</div>
    <a class="quake-card-link" href="${link}" target="_blank" rel="noopener noreferrer">Live gauge chart (IOC) ↗</a>
  </div>`;
}

export function renderGauges(layer, data) {
  layer.clearLayers();
  if (!data) return;
  const order = { x: 0, r: 1, n: 2, u: 3, t: 4 };                      // draw the interesting ones last, on top
  [...data.stations].sort((a, b) => (order[a.s] ?? 0) - (order[b.s] ?? 0)).forEach(s => {
    const look = LOOK[s.s] || LOOK.x;
    const m = track(L.circleMarker([s.lat, wrapLon(s.lon)], { radius: look.r, color: look.color, weight: s.s === 't' || s.s === 'u' ? 2 : 1, fillColor: look.color, fillOpacity: look.op, opacity: Math.min(1, look.op + 0.2), pane: 'gauges' }), s.lon);
    m.bindTooltip(s.n, { direction: 'top', className: 'obs-label' });
    m.bindPopup(() => cardHtml(s, data.quakes), { maxWidth: 320, minWidth: 260, maxHeight: 520, className: 'quake-popup buoy-popup', autoPanPaddingTopLeft: [50, 75], autoPanPaddingBottomRight: [20, 60] });
    m.addTo(layer);
  });
}
