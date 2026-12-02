// earthtracker-detector (Cloudflare Worker)
// Cron scans USGS every 5 min, stores notable events in KV (binding: ANOMALY_KV),
// and serves them at GET / as { lastScan, history: [{ timestamp, summary }] }.
//
// Notable events:
//   * Hot zone: 4+ quakes (any size) within 25 km in the last 3 hours
//   * Swarm:    3+ M4.0+ quakes within 75 km in the last 24 hours
//   * Major:    any M5.5+ quake in the last 24 hours
//
// Also relays NOAA DART buoy files at GET /dart/<station id> (see relayDart).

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

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: CORS });
    }
    const path = new URL(request.url).pathname;
    const dart = path.match(/^\/dart\/([^/]+)$/);
    if (dart) return relayDart(dart[1]);
    if (path !== '/') {
      return new Response('Not found', { status: 404, headers: CORS });
    }

    const { lastScan, history } = await loadState(env);
    return Response.json({ lastScan, history }, {
      headers: { ...CORS, 'Cache-Control': 'public, max-age=60' },
    });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(scan(env));
  },
};
