// The official USGS aftershock forecast of one quake, read live from USGS (the latest version of its "oaf" product), for
// the quake card (Live) and the Aftershock forecasts Research view. js/analysis/aftershock-forecast.js reads and scores it.
import { escapeHtml } from '../util.js';
import { oafVersions, versionContent, compactForecast } from '../analysis/aftershock-forecast.js';

const BASE = 'https://earthquake.usgs.gov/fdsnws/event/1/query';
const cache = new Map();   // id -> {at, promise}
export const oafPage = (id) => `https://earthquake.usgs.gov/earthquakes/eventpage/${encodeURIComponent(id)}/oaf/forecast`;

// the latest forecast: {ev, f (compact), obs: [{magnitude, count}], advisory} or null when USGS has none
export function latestForecast(id) {
  const c = cache.get(id);
  if (c && Date.now() - c.at < 10 * 60e3) return c.promise;
  const promise = (async () => {
    const r = await fetch(`${BASE}?eventid=${encodeURIComponent(id)}&format=geojson`);
    if (!r.ok) throw new Error(`USGS ${r.status}`);
    const j = await r.json(), vers = oafVersions(j), last = vers[vers.length - 1];
    if (!last) return null;
    const c2 = versionContent(last);
    const fc = c2?.fc || (c2?.url ? await (await fetch(c2.url)).json() : null);
    if (!fc?.forecast?.length) return null;
    const ev = { id, time: j.properties.time, mag: j.properties.mag, place: j.properties.place, lat: j.geometry.coordinates[1], lon: j.geometry.coordinates[0] };
    return { ev, f: compactForecast(fc, ev), obs: fc.observations || [], advisory: fc.advisoryTimeFrame || '' };
  })();
  cache.set(id, { at: Date.now(), promise });
  promise.catch(() => cache.delete(id));
  return promise;
}

export const pct = (p) => (p >= 0.995 ? '>99%' : p < 0.01 ? (p < 0.001 ? '<0.1%' : '<1%') : `${Math.round(p * 100)}%`);
const range = (lo, hi) => (lo == null || hi == null ? '' : lo === hi ? `${lo}` : `${lo}–${hi}`);
const ago = (t) => { const m = (Date.now() - t) / 60e3; return m < 90 ? `${Math.max(1, Math.round(m))} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };

// the table of chances: one row per size, one column per window (only the windows that haven't ended)
export function forecastTable(f, now = Date.now()) {
  const wins = f.windows.filter(w => w.to > now);
  if (!wins.length) return '<div class="hist-sum hist-muted">This forecast has run its course.</div>';
  const sizes = wins[0].bins.map(b => b[0]);
  const head = wins.map(w => `<th>next ${escapeHtml(w.label.replace(/^1 /, '').toLowerCase())}</th>`).join('');
  const rows = sizes.map((m, i) => `<tr><td>M${m}+</td>${wins.map(w => { const b = w.bins[i]; return `<td title="${b && range(b[2], b[3]) ? `95% range: ${range(b[2], b[3])} aftershocks` : ''}">${b ? pct(b[1]) : ''}</td>`; }).join('')}</tr>`).join('');
  return `<table class="oaf-table"><tr><th>chance of</th>${head}</tr>${rows}</table>`;
}

// the card section: the latest forecast, how many aftershocks so far, and a link to USGS's page
export function forecastHtml(d, now = Date.now()) {
  if (!d) return '<div class="hist-sum hist-muted">USGS has no aftershock forecast for this quake.</div>';
  const so = d.obs.filter(o => o.count > 0).map(o => `${o.count} of M${o.magnitude}+`).join(', ');
  return `<div class="oaf-block">
    <div class="oaf-head">USGS aftershock forecast <span class="hist-muted">(updated ${ago(d.f.created)})</span></div>
    ${forecastTable(d.f, now)}
    <div class="hist-sum hist-muted">Within ${Math.round(d.f.region.r)} km. ${so ? `So far: ${escapeHtml(so)}.` : 'No aftershocks of M3+ recorded so far.'} The chance of at least one; a bigger quake than this one is possible but less likely.</div>
    <a class="oaf-link" href="${oafPage(d.ev.id)}" target="_blank" rel="noopener noreferrer">Full forecast at USGS ↗</a></div>`;
}

// The card's slot for the forecast: the forecast itself once loaded (a popup redraws its content from scratch when it
// resizes), else a placeholder that fillForecast fills.
const rendered = new Map();   // id -> {html, at}
export function forecastSlot(id) {
  const r = rendered.get(id), fresh = r && Date.now() - r.at < 10 * 60e3;
  return `<div class="quake-card-oaf" data-id="${escapeHtml(id)}"${fresh ? ' data-filled="1"' : ''}>${fresh ? r.html : '<div class="hist-sum hist-muted">Loading the USGS aftershock forecast…</div>'}</div>`;
}
// fill a placeholder (done: called after, to let the popup redraw and resize)
export function fillForecast(el, id, done) {
  if (!el || el.dataset.filled) return;
  el.dataset.filled = '1';
  latestForecast(id).then(d => forecastHtml(d))
    .catch(() => `<div class="hist-sum hist-muted">The USGS aftershock forecast couldn't be loaded right now. <a href="${oafPage(id)}" target="_blank" rel="noopener noreferrer">Open it at USGS ↗</a></div>`)
    .then(html => { rendered.set(id, { html, at: Date.now() }); el.innerHTML = html; done?.(); });
}
