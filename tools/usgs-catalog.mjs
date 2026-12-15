// Fetches every earthquake in the USGS catalogue (ComCat) for a time span and optional box, splitting the span until each
// request is under the service's 20 000-event limit. Used by build-background.mjs and the hot-zone backtest (Node only).
const UA = { 'user-agent': 'EarthTracker (+https://earthtracker.net)' };
const BASE = 'https://earthquake.usgs.gov/fdsnws/event/1/';
const LIMIT = 19000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 23);

async function get(path, params, as) {
  const url = BASE + path + '?' + new URLSearchParams(params);
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(180000) });
      if (r.status === 204) return as === 'json' ? { count: 0 } : '';
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return as === 'json' ? await r.json() : await r.text();
    } catch (e) {
      if (i === 4) throw new Error(`${url}: ${e.message}`);
      await new Promise(res => setTimeout(res, 5000 * (i + 1)));
    }
  }
}

// one CSV line -> fields (handles quoted fields with commas)
function splitCsv(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function parseCsv(text) {
  const lines = text.split('\n'); if (lines.length < 2) return [];
  const h = splitCsv(lines[0]), col = (n) => h.indexOf(n);
  const [ti, la, lo, de, ma, id] = ['time', 'latitude', 'longitude', 'depth', 'mag', 'id'].map(col);
  const out = [];
  for (let k = 1; k < lines.length; k++) {
    if (!lines[k]) continue;
    const f = splitCsv(lines[k]);
    const e = { id: f[id], time: Date.parse(f[ti]), lat: +f[la], lon: +f[lo], depth: +f[de], mag: f[ma] === '' ? NaN : +f[ma] };
    if (Number.isFinite(e.time) && Number.isFinite(e.mag) && Number.isFinite(e.lat) && Number.isFinite(e.lon)) out.push(e);
  }
  return out;
}

// box: { minlatitude, maxlatitude, minlongitude, maxlongitude } or {}. onProgress(n quakes so far) is optional.
export async function fetchCatalog(startMs, endMs, box = {}, onProgress) {
  const all = [];
  const span = async (a, b) => {
    const p = { starttime: iso(a), endtime: iso(b), eventtype: 'earthquake', ...box };
    const { count } = await get('count', { ...p, format: 'geojson' }, 'json');
    if (!count) return;
    if (count > LIMIT && b - a > 60e3) { const m = Math.floor((a + b) / 2); await span(a, m); await span(m, b); return; }
    for (const e of parseCsv(await get('query', { ...p, format: 'csv', orderby: 'time-asc', limit: '20000' }, 'text'))) if (e.time >= a && e.time < b) all.push(e);
    if (onProgress) onProgress(all.length);
  };
  // whole months first, so the count requests stay few
  for (let a = startMs; a < endMs; a += 30 * 86400e3) await span(a, Math.min(endMs, a + 30 * 86400e3));
  const seen = new Set();
  return all.filter(e => !seen.has(e.id) && seen.add(e.id)).sort((x, y) => x.time - y.time);
}

// The whole catalogue above a magnitude for a long span, with as few requests as possible: one query per span (a year to
// start with), halved whenever it comes back full. Used for the historical catalogue (build-history.mjs), where most
// years have under 20 000 quakes of M4+, so a century takes a little over a hundred requests.
export async function fetchCatalogSpans(startMs, endMs, params = {}, spanMs = 365.25 * 86400e3, onProgress) {
  const all = [];
  const span = async (a, b) => {
    const p = { starttime: iso(a), endtime: iso(b), eventtype: 'earthquake', orderby: 'time-asc', limit: String(LIMIT), format: 'csv', ...params };
    const got = parseCsv(await get('query', p, 'text'));
    if (got.length >= LIMIT && b - a > 60e3) { const m = Math.floor((a + b) / 2); await span(a, m); await span(m, b); return; }
    for (const e of got) if (e.time >= a && e.time < b) all.push(e);
    if (onProgress) onProgress(all.length, b);
  };
  for (let a = startMs; a < endMs; a += spanMs) await span(a, Math.min(endMs, a + spanMs));
  const seen = new Set();
  return all.filter(e => !seen.has(e.id) && seen.add(e.id)).sort((x, y) => x.time - y.time);
}
