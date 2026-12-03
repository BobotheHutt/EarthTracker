// earthtracker-detector (Cloudflare Worker)
// Cron scans USGS every 5 min, stores notable events in KV (binding: ANOMALY_KV),
// and serves them at GET / as { lastScan, history: [{ timestamp, summary }] }.
//
// Notable events:
//   * Hot zone: 4+ quakes (any size) within 25 km in the last 3 hours
//   * Swarm:    3+ M4.0+ quakes within 75 km in the last 24 hours
//   * Major:    any M5.5+ quake in the last 24 hours
//
// Also relays NOAA DART buoy files at GET /dart/<station id> (see relayDart), and runs the tsunami "fast lane" (see fastLane):
// when a large shallow quake could be reaching some buoys, it re-checks just those buoys every minute and serves the result at
// GET /buoys-live. Set the cron trigger to every minute (* * * * *); the quake scan below still only runs every 5th minute.
// It also starts the GitHub data workflows on time (see dispatchJobs).

const HOT_RADIUS_KM = 25;
const HOT_MIN_EVENTS = 4;
const HOT_WINDOW_MS = 3 * 3600 * 1000;
const SWARM_MIN_MAG = 4.0;
const SWARM_RADIUS_KM = 75;
const SWARM_MIN_EVENTS = 3;
const SWARM_WINDOW_MS = 24 * 3600 * 1000;
const MAJOR_MAG = 5.5;
const KEEP_MS = 24 * 3600 * 1000;
const MAX_HISTORY = 50;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function loadState(env) {
  const state = await env.ANOMALY_KV.get('log', 'json');
  return state || { lastScan: null, history: [], seen: {} };
}

async function fetchQuakes(minMag, windowMs, limit) {
  const start = new Date(Date.now() - windowMs).toISOString().slice(0, 19);
  const url = 'https://earthquake.usgs.gov/fdsnws/event/1/query' +
    `?format=geojson&minmagnitude=${minMag}&orderby=time&limit=${limit}&starttime=${start}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`USGS HTTP ${res.status}`);
  const data = await res.json();
  return (data.features || [])
    .filter(f => Number.isFinite(f.properties.mag))
    .map(f => ({
      id: f.id,
      mag: f.properties.mag,
      place: f.properties.place || 'Unknown location',
      time: f.properties.time,
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
    }));
}

// Seed-based clusters: 'minEvents' or more quakes within 'radiusKm' of a seed. Biggest quakes seed first.
function cluster(quakes, radiusKm, minEvents) {
  const sorted = [...quakes].sort((a, b) => b.mag - a.mag);
  const used = new Set();
  const out = [];
  for (const seed of sorted) {
    if (used.has(seed.id)) continue;
    const group = sorted.filter(o => !used.has(o.id) && distanceKm(seed.lat, seed.lon, o.lat, o.lon) <= radiusKm);
    if (group.length < minEvents) continue;
    group.forEach(g => used.add(g.id));
    out.push({
      seed,
      group,
      peak: Math.max(...group.map(g => g.mag)),
      latest: Math.max(...group.map(g => g.time)),
      hours: Math.max(1, Math.round((Math.max(...group.map(g => g.time)) - Math.min(...group.map(g => g.time))) / 3600000)),
      place: seed.place.includes(' of ') ? seed.place.split(' of ').pop() : seed.place,
    });
  }
  return out;
}

async function scan(env) {
  const now = Date.now();
  const [recent, big] = await Promise.all([
    fetchQuakes(1, HOT_WINDOW_MS, 1000),     // everything in the last 3 h (for hot zones)
    fetchQuakes(SWARM_MIN_MAG, SWARM_WINDOW_MS, 500), // M4+ over 24 h (swarms + major quakes)
  ]);

  const state = await loadState(env);
  const found = [];

  // Major quakes (M5.5+)
  for (const q of big) {
    if (q.mag >= MAJOR_MAG && !state.seen[q.id]) {
      state.seen[q.id] = now;
      found.push({ timestamp: q.time, summary: `M${q.mag.toFixed(1)} major quake: ${q.place}` });
    }
  }

  // Hot zones. (Seen-key prefix 'swarm:' kept so events already logged are not logged twice.)
  for (const c of cluster(recent, HOT_RADIUS_KM, HOT_MIN_EVENTS)) {
    if (c.group.some(g => state.seen['swarm:' + g.id])) continue;
    c.group.forEach(g => { state.seen['swarm:' + g.id] = now; });
    found.push({
      timestamp: c.latest,
      summary: `Hot zone: ${c.group.length} quakes near ${c.place} (peak M${c.peak.toFixed(1)})`,
    });
  }

  // Swarms
  for (const c of cluster(big, SWARM_RADIUS_KM, SWARM_MIN_EVENTS)) {
    if (c.group.some(g => state.seen['seq:' + g.id])) continue;
    c.group.forEach(g => { state.seen['seq:' + g.id] = now; });
    found.push({
      timestamp: c.latest,
      summary: `Swarm: ${c.group.length} M4+ quakes near ${c.place} over ${c.hours} h (peak M${c.peak.toFixed(1)})`,
    });
  }

  // Merge, trim old entries, prune the seen map
  state.history = [...found, ...state.history]
    .filter(h => now - h.timestamp < KEEP_MS)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, MAX_HISTORY);
  for (const k of Object.keys(state.seen)) {
    if (now - state.seen[k] > KEEP_MS) delete state.seen[k];
  }
  state.lastScan = now;

  await env.ANOMALY_KV.put('log', JSON.stringify(state));
  return found.length;
}

// Relay for NOAA DART buoy files. NOAA's server doesn't allow other websites to read it from a browser,
// so the Worker fetches it (cached for 5 minutes at Cloudflare's edge) and adds the permission header.
// Only station ids that look like DART ids are accepted, and it just passes the text through (no parsing).
async function relayDart(id) {
  if (!/^\d{5,7}$/.test(id)) return new Response('Not found', { status: 404, headers: CORS });
  const res = await fetch(`https://www.ndbc.noaa.gov/data/realtime2/${id}.dart`, { cf: { cacheTtl: 300, cacheEverything: true } });
  if (!res.ok) return new Response('No data for that station', { status: 404, headers: CORS });
  return new Response(res.body, {
    headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Tsunami fast lane. The GitHub Action (tools/build-buoys.mjs) analyses all buoys every ~5 minutes and publishes
// buoys.json, including a compact tide model for each buoy. When a large shallow quake could be reaching some buoys
// (or NOAA has one in event mode), this re-checks only those buoys every minute with that saved model: parse the newest
// lines of the NOAA file, subtract the tide, high-pass, compare with the buoy's threshold. Light enough to run each minute.
const BUOYS = [["21415",50.12,171.867],["21418",38.84,148.753],["21420",28.98,134.973],["23218",10.165,88.5],["23223",17.333,89.483],["23401",8.86,88.55],["23461",9.554,95.671],["32401",-20.611,-73.394],["32402",-26.743,-73.983],["32403",-23.163,-72.037],["32413",-7.432,-93.464],["41420",23.433,-67.386],["41421",23.44,-63.834],["41425",28.639,-65.774],["42407",15.276,-68.191],["42409",25.799,-89.291],["44403",41.928,-61.664],["46402",50.913,-164.147],["46403",52.7,-156.983],["46404",45.852,-128.745],["46407",42.704,-128.895],["46408",49.677,-169.825],["46409",55.338,-148.575],["46410",57.641,-143.771],["46411",39.337,-127.04],["46414",53.756,-152.456],["46415",53.029,-139.889],["46416",49.939,-134.427],["46419",48.812,-129.621],["51407",19.53,-156.601],["51425",-9.511,-176.258],["52401",19.282,155.759],["52402",11.928,153.876],["52404",20.625,132.228],["52405",12.992,132.232],["52406",-5.374,164.99],["55012",-15.664,158.453],["55015",-46.956,160.343],["55023",-14.715,153.537],["56001",-14.046,110.028]]; // [id, lat, lon] copy of js/feeds/dart-stations.js
const MODELS_URL = 'https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data/buoys.json';
const CONSTITUENTS = [13.398661, 13.943036, 15.041069, 27.895355, 28.439730, 28.984104, 29.528479, 30.0,
  43.476156, 57.423834, 57.968208, 58.984104, 86.952313]; // same order as js/analysis/tide.js
const FAST_MIN_MAG = 6.5, FAST_MAX_DEPTH_KM = 100, FAST_WINDOW_H = 36, MAX_LIVE_BUOYS = 8;
const LIVE_MIN_WRITE_MS = 3 * 60 * 1000;

function tideOnly(c, t0, t) {
  const hrs = (t - t0) / 3600;
  let s = 0;
  for (let k = 0; k < CONSTITUENTS.length; k++) {
    const w = 2 * Math.PI * CONSTITUENTS[k] / 360 * hrs;
    s += c[2 * k] * Math.cos(w) + c[2 * k + 1] * Math.sin(w);
  }
  return s;
}

// Rows [t, type, height] from the NEWEST part of an NDBC .dart file (newest line first), about `hours` back, oldest first.
function parseTail(text, hours) {
  const rows = [];
  let pos = 0, stopT = null;
  while (pos < text.length && rows.length < 9000) {
    let nl = text.indexOf('\n', pos); if (nl < 0) nl = text.length;
    if (text.charCodeAt(pos) !== 35 /* # */ && nl > pos) {
      const p = text.slice(pos, nl).trim().split(/\s+/);
      if (p.length >= 8) {
        const v = parseFloat(p[7]);
        if (v > 0 && v < 9000) {
          const t = Date.UTC(+p[0], +p[1] - 1, +p[2], +p[3], +p[4], +p[5]) / 1000;
          const type = +p[6];
          if (stopT === null && type === 1) stopT = t - hours * 3600;
          if (stopT !== null && t < stopT) break;
          rows.push([t, type, v]);
        }
      }
    }
    pos = nl + 1;
  }
  return rows.reverse();
}

// Centered +-1.25 h mean removal via prefix sums (same as the full analysis).
function highpass(t, r) {
  const n = t.length, cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + r[i];
  const out = new Float64Array(n), half = 1.25 * 3600;
  let lo = 0, hi = 0;
  for (let i = 0; i < n; i++) {
    while (t[lo] < t[i] - half) lo++;
    if (hi < i) hi = i;
    while (hi < n && t[hi] <= t[i] + half) hi++;
    out[i] = r[i] - (cs[hi] - cs[lo]) / (hi - lo);
  }
  return out;
}

const r2 = (n) => Math.round(n * 100) / 100;

// Same fields as an entry in buoys.json (without the model).
function analyseFast(rows, fm) {
  const reg = rows.filter(r => r[1] === 1);
  if (reg.length < 20) return null;
  const endT = reg[reg.length - 1][0];
  const sel = reg.filter(r => r[0] > endT - 14 * 3600);
  const t = Float64Array.from(sel, r => r[0]);
  const resid = Float64Array.from(sel, r => (r[2] - tideOnly(fm.c, fm.t0, r[0])) * 100);
  const hp = highpass(t, resid);
  const series = [];
  for (let i = 0; i < t.length; i++) if (t[i] >= endT - 12 * 3600) series.push({ t: t[i], cm: r2(hp[i]) });
  const last6 = series.filter(p => p.t >= endT - 6 * 3600);
  const over = last6.map(p => Math.abs(p.cm) > fm.th);
  const consecutive = over.some((o, i) => o && over[i - 1]);
  const peak = last6.reduce((m, p) => Math.max(m, Math.abs(p.cm)), 0);

  // NOAA event mode (1-minute / 15-second lines in the last 36 h) and the biggest swing in it
  const ev = rows.filter(r => r[1] !== 1 && r[0] > endT - 36 * 3600);
  let event = null;
  if (ev.length) {
    const n = ev.length, cs = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + ev[i][2];
    let lo = 0, hi = 0, peakCm = 0;
    for (let i = 0; i < n; i++) {
      while (ev[lo][0] < ev[i][0] - 1200) lo++;
      if (hi < i) hi = i;
      while (hi < n && ev[hi][0] <= ev[i][0] + 1200) hi++;
      peakCm = Math.max(peakCm, Math.abs((ev[i][2] - (cs[hi] - cs[lo]) / (hi - lo)) * 100));
    }
    event = { from: ev[0][0], to: ev[n - 1][0], samples: n, peakCm: r2(peakCm) };
  }
  const lastRow = reg[reg.length - 1];
  return {
    latest: { t: lastRow[0], heightM: lastRow[2], residualCm: r2(hp[hp.length - 1]) },
    endT, threshold: fm.th, peak: r2(peak), consecutive, watch: over.some(Boolean), series, event
  };
}

function kmBetween(lat1, lon1, lat2, lon2) { return distanceKm(lat1, lon1, lat2, lon2); }

// Which buoys deserve a minute-by-minute look right now? Those a big shallow quake's wave could be reaching (a loose window
// around the straight-line travel time at 450-950 km/h), nearest-to-arrival first, plus buoys NOAA has in event mode.
function buoysInPlay(quakes, models, now) {
  const picks = new Map();
  for (const q of quakes) {
    for (const [id, lat, lon] of BUOYS) {
      const km = kmBetween(q.lat, q.lon, lat, lon);
      const early = q.time + km / 950 * 3600000 - 1800000, late = q.time + km / 450 * 3600000 + 2 * 3600000;
      if (now < early || now > late) continue;
      const centre = q.time + km / 750 * 3600000;
      const score = Math.abs(now - centre);
      if (!picks.has(id) || score < picks.get(id)) picks.set(id, score);
    }
  }
  for (const [id, m] of Object.entries(models)) if (m && m.event && now / 1000 - m.event.to < 6 * 3600 && !picks.has(id)) picks.set(id, 1e12);
  return [...picks.entries()].sort((a, b) => a[1] - b[1]).slice(0, MAX_LIVE_BUOYS).map(e => e[0]);
}

async function fastLane(env) {
  const now = Date.now();
  const start = new Date(now - FAST_WINDOW_H * 3600000).toISOString().slice(0, 19);
  const res = await fetch('https://earthquake.usgs.gov/fdsnws/event/1/query' +
    `?format=geojson&minmagnitude=${FAST_MIN_MAG}&orderby=time&limit=20&starttime=${start}`);
  if (!res.ok) return;
  const quakes = ((await res.json()).features || [])
    .filter(f => f.geometry.coordinates[2] <= FAST_MAX_DEPTH_KM && Number.isFinite(f.properties.mag))
    .map(f => ({ time: f.properties.time, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));

  const prev = (await env.ANOMALY_KV.get('live', 'json')) || { generated: 0, buoys: {} };
  let models = {};
  const needModels = quakes.length > 0 || Object.keys(prev.buoys).length > 0;
  if (needModels) {
    const m = await fetch(MODELS_URL, { cf: { cacheTtl: 120, cacheEverything: true } });
    if (m.ok) models = (await m.json()).buoys || {};
  }
  const ids = quakes.length || Object.keys(models).length ? buoysInPlay(quakes, models, now) : [];

  const live = {};
  for (const id of ids) {
    const fm = models[id] && models[id].fm;
    if (!fm) continue;
    try {
      const f = await fetch(`https://www.ndbc.noaa.gov/data/realtime2/${id}.dart`, { cf: { cacheTtl: 45, cacheEverything: true } });
      if (!f.ok) continue;
      const a = analyseFast(parseTail(await f.text(), 15), fm);
      if (a) live[id] = a;
    } catch (e) { /* skip this buoy this minute */ }
  }

  // Write only when something changed (KV writes are limited), or every few minutes to keep the timestamp fresh
  const key = (b) => Object.keys(b).sort().map(id => id + (b[id].watch ? 'w' : '') + (b[id].consecutive ? 'c' : '') + (b[id].event ? 'e' : '')).join(',');
  const changed = key(live) !== key(prev.buoys);
  if (!changed && (Object.keys(live).length === 0 || now - prev.generated < LIVE_MIN_WRITE_MS)) return;
  await env.ANOMALY_KV.put('live', JSON.stringify({ generated: now, buoys: live }));
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: CORS });
    }
    const path = new URL(request.url).pathname;
    const dart = path.match(/^\/dart\/([^/]+)$/);
    if (dart) return relayDart(dart[1]);
    if (path === '/buoys-live') {
      const live = (await env.ANOMALY_KV.get('live', 'json')) || { generated: 0, buoys: {} };
      return Response.json(live, { headers: { ...CORS, 'Cache-Control': 'public, max-age=30' } });
    }
    if (path !== '/') {
      return new Response('Not found', { status: 404, headers: CORS });
    }

    const { lastScan, history } = await loadState(env);
    return Response.json({ lastScan, history }, {
      headers: { ...CORS, 'Cache-Control': 'public, max-age=60' },
    });
  },

  async scheduled(event, env, ctx) {
    // Runs every minute: the tsunami fast lane every time, the quake scan only on every 5th minute
    ctx.waitUntil(fastLane(env).catch(() => {}));
    const t = new Date(event.scheduledTime);
    if (t.getUTCMinutes() % 5 === 0) ctx.waitUntil(scan(env));
    ctx.waitUntil(dispatchJobs(env, t).catch(() => {}));
  },
};

// GitHub's own cron can start scheduled workflows hours late (or never), so this Worker starts the four data jobs itself
// through the workflow_dispatch API. Needs a Worker secret GH_TOKEN (fine-grained token, this repo only, Actions: read and write).
const GH_REPO = 'BobotheHutt/EarthTracker';
async function dispatchJobs(env, t) {
  if (!env.GH_TOKEN) return;
  const m = t.getUTCMinutes();
  const h = t.getUTCHours();
  const jobs = [];
  if (m % 5 === 0) jobs.push('buoys.yml');                  // DART buoy analysis, every 5 min
  if (m % 15 === 5) jobs.push('gauges.yml');                // coastal gauges, every 15 min
  if (m % 15 === 10) jobs.push('magnetometers.yml');         // magnetometers, every 15 min
  if (m === 10 && h % 6 === 0) jobs.push('volcanoes.yml');   // volcanoes, every 6 h
  await Promise.all(jobs.map(async (file) => {
    const r = await fetch(`https://api.github.com/repos/${GH_REPO}/actions/workflows/${file}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GH_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'earthtracker-detector',
      },
      body: JSON.stringify({ ref: 'main' }),
    });
    if (!r.ok) console.log('dispatch', file, r.status);
  }));
}
