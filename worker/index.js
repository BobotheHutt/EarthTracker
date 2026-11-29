// earthtracker-detector (Cloudflare Worker)
// Cron scans USGS every 5 min, stores anomalies in KV (binding: ANOMALY_KV),
// and serves them at GET / as { lastScan, history: [{ timestamp, summary }] }.

const SWARM_RADIUS_KM = 25;
const SWARM_MIN_EVENTS = 4;
const SWARM_WINDOW_MS = 3 * 3600 * 1000;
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

async function scan(env) {
  const now = Date.now();
  const start = new Date(now - SWARM_WINDOW_MS).toISOString().slice(0, 19);
  const url = 'https://earthquake.usgs.gov/fdsnws/event/1/query' +
    `?format=geojson&minmagnitude=1&orderby=time&limit=1000&starttime=${start}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`USGS HTTP ${res.status}`);
  const data = await res.json();

  const quakes = (data.features || [])
    .filter(f => Number.isFinite(f.properties.mag))
    .map(f => ({
      id: f.id,
      mag: f.properties.mag,
      place: f.properties.place || 'Unknown location',
      time: f.properties.time,
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
    }));

  const state = await loadState(env);
  const found = [];

  for (const q of quakes) {
    if (q.mag >= MAJOR_MAG && !state.seen[q.id]) {
      state.seen[q.id] = now;
      found.push({ timestamp: q.time, summary: `M${q.mag.toFixed(1)} major quake: ${q.place}` });
    }
  }

  const used = new Set();
  for (const seed of quakes) {
    if (used.has(seed.id)) continue;
    const cluster = quakes.filter(o => distanceKm(seed.lat, seed.lon, o.lat, o.lon) <= SWARM_RADIUS_KM);
    if (cluster.length < SWARM_MIN_EVENTS) continue;
    cluster.forEach(c => used.add(c.id));
    if (cluster.some(c => state.seen['swarm:' + c.id])) continue;
    cluster.forEach(c => { state.seen['swarm:' + c.id] = now; });
    const peak = Math.max(...cluster.map(c => c.mag));
    const place = seed.place.includes(' of ') ? seed.place.split(' of ').pop() : seed.place;
    found.push({
      timestamp: Math.max(...cluster.map(c => c.time)),
      summary: `Swarm: ${cluster.length} quakes near ${place} (peak M${peak.toFixed(1)})`,
    });
  }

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

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: CORS });
    }
    if (new URL(request.url).pathname !== '/') {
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
