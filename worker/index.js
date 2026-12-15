// earthtracker-detector (Cloudflare Worker)
// Relays NOAA DART buoy files at GET /dart/<station id> (see relayDart), and runs the tsunami "fast lane" (see fastLane):
// when a large shallow quake could be reaching some buoys, it re-checks just those buoys every minute and serves the result at
// GET /buoys-live (stored in KV, binding ANOMALY_KV, key 'live'). Set the cron trigger to every minute (* * * * *).
// It also starts the GitHub data workflows on time (see dispatchJobs), and relays two national quake lists that other
// websites can't read directly: Iceland at GET /iceland, Mexico at GET /mexico, India at GET /india and Taiwan at
// GET /taiwan (see relayIceland, relayList, relayIndia, relayTaiwan), and the
// latest bulletins of NOAA's two tsunami warning centres at GET /tsunami-noaa (see relayNoaa).
// (Until Dec 2026 it also scanned USGS every 5 minutes for a "Notable Events" log at GET /. The site stopped showing that
// log on Dec 3 2026 and works out hot zones and sequences in the browser, so the scan was removed. GET / now answers with
// a short status.)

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

// Iceland's earthquakes, from the Icelandic Met Office's own earthquake page (the last 48 hours, every size). The page
// doesn't let other websites read it, and the Met Office's data feed has no coordinates, so the Worker reads the quake list
// the page carries (VI.quakeInfo) and serves it as JSON. Cached for 2 minutes at Cloudflare's edge.
// Each entry there looks like {'t':new Date(2026,12-1,15,4,41,33),'lat':'63.952','lon':'-21.937','dep':'0.0','s':'0.4',
// 'q':'50.0','dL':'7.7','dD':'SSW','dR':'Helgafell'}: time in Iceland (= UTC all year), size, quality (99 = reviewed by a
// seismologist), and distance/direction/place.
const ICELAND_PAGE = 'https://en.vedur.is/earthquakes-and-volcanism/earthquakes/';
function parseIceland(html) {
  const out = [];
  for (const m of String(html).matchAll(/\{'t':new Date\(([^)]*)\)([^}]*)\}/g)) {
    const d = m[1].split(',').map(x => x.split('-').reduce((a, b, i) => (i ? a - b : +b), 0));   // "12-1" -> 11
    const f = {}; for (const kv of m[2].matchAll(/'(\w+)':'([^']*)'/g)) f[kv[1]] = kv[2];
    const time = Date.UTC(d[0], d[1], d[2], d[3] || 0, d[4] || 0, d[5] || 0);
    const q = { time, lat: +f.lat, lon: +f.lon, depth: +f.dep || 0, mag: +f.s, reviewed: +f.q >= 99,
      place: f.dR ? `${f.dL} km ${f.dD} of ${f.dR}` : '' };
    if (![q.time, q.lat, q.lon, q.mag].every(Number.isFinite)) continue;
    q.id = `${time / 1000}_${f.lat}_${f.lon}`;
    out.push(q);
  }
  return out;
}
// Mexico's earthquakes, from the Servicio Sismológico Nacional's "últimos sismos (UTC)" page, which carries the last three
// days as lists in its script: epiData1d/2d/3d (reviewed, newest day first) and epiDataPre (preliminary). Each entry is
// ["2026-12-14","22:44:42","23.017","-109.772","10.6","2.3","8 km al SUROESTE de  SAN JOSE DEL CABO, BCS"], in UTC.
// SSN puts quakes below M4 in a daily report, so the smaller ones can arrive up to a day late.
const SSN_PAGE = 'http://www.ssn.unam.mx/sismicidad/ultimos-utc/';
function parseMexico(html) {
  const out = [], seen = new Set();
  for (const m of String(html).matchAll(/epiData(\w+)\s*=\s*(\[\s*\]|\[\[[\s\S]*?\]\])\s*;/g)) {
    let rows; try { rows = JSON.parse(m[2]); } catch { continue; }
    for (const r of rows) {
      const time = Date.parse(`${r[0]}T${String(r[1]).padStart(8, '0')}Z`);
      const q = { time, lat: +r[2], lon: +r[3], depth: +r[4] || 0, mag: +r[5], place: String(r[6] || '').replace(/\s+/g, ' ').trim(),
        reviewed: m[1] !== 'Pre' };
      if (![q.time, q.lat, q.lon, q.mag].every(Number.isFinite)) continue;
      q.id = `${time / 1000}_${r[2]}_${r[3]}`;
      if (seen.has(q.id)) continue;
      seen.add(q.id); out.push(q);
    }
  }
  return out;
}

// India's earthquakes, from the National Center for Seismology's "recent earthquakes" page. The page is a table of the past
// year, newest first, one row per quake (India and its neighbours, mostly M2.5 and up), in India time (UTC+5:30):
//   <td>2026-12-15 23:58:28 IST</td> <td>25.034</td> <td>94.875</td> <td>115</td> <td>3.6 </td> <td>Myanmar</td>
//   <td>41km ENE of Ukhrul, Manipur, India</td> <td><a href="https://riseq.seismo.gov.in/riseq/earthquake/event/<id>/Reviewed"
// (date and time, latitude, longitude, depth km, magnitude, region, place, the quake's own page).
const NCS_PAGE = 'https://riseq.seismo.gov.in/riseq/earthquake/recent_earthquake';
const NCS_ROW = /<td>\s*(\d{4}-\d\d-\d\d) (\d\d?:\d\d:\d\d) IST\s*<\/td>\s*<td>\s*([-\d.]+)\s*<\/td>\s*<td>\s*([-\d.]+)\s*<\/td>\s*<td>\s*([-\d.]*)\s*<\/td>\s*<td>\s*([-\d.]+)\s*<\/td>\s*<td>([^<]*)<\/td>\s*<td>([^<]*)<\/td>\s*<td>\s*<a href="([^"]+)"/g;
function parseIndia(html, since = -Infinity) {
  const out = [], seen = new Set();
  for (const m of String(html).matchAll(NCS_ROW)) {
    const time = Date.parse(`${m[1]}T${m[2].padStart(8, '0')}+05:30`);
    if (time < since) break;                                   // newest first: everything after this is older
    const link = m[9].match(/\/earthquake\/event\/(.+)\/(\w+)\/?$/);
    const q = { time, lat: +m[3], lon: +m[4], depth: +m[5] || 0, mag: +m[6], region: m[7].trim(), place: m[8].replace(/\s+/g, ' ').trim(),
      id: link ? link[1] : `${time / 1000}_${m[3]}_${m[4]}`, reviewed: link ? /^reviewed$/i.test(link[2]) : false,
      url: m[9].startsWith('https://riseq.seismo.gov.in/') ? m[9] : '' };
    if (![q.time, q.lat, q.lon, q.mag].every(Number.isFinite) || seen.has(q.id)) continue;
    seen.add(q.id); out.push(q);
  }
  return out;
}
// The page is about 3 MB (a year of quakes, twice: as a table and as a map layer), but the site only needs the last day.
// The table is newest first, so the page is read only until a row older than two days has come in, then the download is
// stopped. Cached at Cloudflare's edge for 5 minutes, like Mexico.
async function relayIndia(request) {
  const since = Date.now() - 2 * 86400e3;
  return relayList(request, NCS_PAGE, (html) => parseIndia(html, since), 300, async (res) => {
    const reader = res.body.getReader(), dec = new TextDecoder();
    let text = '', tail = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = dec.decode(value, { stream: true });
      text += chunk;
      const dates = [...(tail + chunk).matchAll(/<td>\s*(\d{4}-\d\d-\d\d \d\d?:\d\d:\d\d) IST/g)];
      tail = chunk.slice(-60);
      const last = dates.at(-1);
      if (last && Date.parse(last[1].replace(' ', 'T') + '+05:30') < since) { await reader.cancel(); break; }
    }
    return text;
  });
}

// Taiwan's earthquakes, from the Central Weather Administration's open data API, which needs a free key: the Worker reads it
// from the secret CWA_KEY (Settings > Variables and Secrets), so the key never reaches the browser. Without it /taiwan answers
// with an empty list. Two English feeds: E-A0015-002, the numbered "significant" felt-quake reports, and E-A0016-002, the
// small-area felt-quake reports; together they are the quakes felt in Taiwan, mostly M3 and up. OriginTime is Taiwan time
// (UTC+8), "2026-12-15 07:58:09". CWA has also used camel-case names (earthquakeInfo.originTime, epiCenter.epiCenterLat.value);
// both are read.
const CWA_FEEDS = ['E-A0015-002', 'E-A0016-002'];
const CWA_PAGE = 'https://scweb.cwa.gov.tw/en-us/earthquake/data/';
const cwaTime = (ms) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 19);   // Taiwan time, as the API's timeFrom wants it
function parseTaiwan(json) {
  const val = (v) => (v && typeof v === 'object' && 'value' in v ? v.value : v);
  const rec = json?.records || json?.result?.records || {};
  const out = [], seen = new Set();
  for (const e of rec.Earthquake || rec.earthquake || []) {
    const info = e.EarthquakeInfo || e.earthquakeInfo || {}, epi = info.Epicenter || info.epiCenter || {};
    const magObj = info.EarthquakeMagnitude || info.magnitude || {};
    const ot = String(info.OriginTime || info.originTime || '').trim().replace(' ', 'T');
    const time = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(ot) ? ot : `${ot}+08:00`);
    const lat = Number(val(epi.EpicenterLatitude ?? epi.epiCenterLat)), lon = Number(val(epi.EpicenterLongitude ?? epi.epiCenterLon));
    const web = String(e.Web || e.web || '');
    const no = Number(e.EarthquakeNo ?? e.earthquakeNo);
    const q = { time, lat, lon, depth: Number(val(info.FocalDepth ?? info.depth)) || 0, mag: Number(val(magObj.MagnitudeValue ?? magObj.magnitudeValue)),
      place: String(epi.Location || epi.location || '').replace(/\s+/g, ' ').trim(), significant: Number.isFinite(no) && no % 1000 !== 0,
      url: /^https:\/\/scweb\.cwa\.gov\.tw\//.test(web) ? web : '' };
    if (![q.time, q.lat, q.lon, q.mag].every(Number.isFinite)) continue;
    q.id = (web.match(/(\d{12,})\/?$/) || [])[1] || `${time / 1000}_${lat}_${lon}`;
    if (seen.has(q.id)) continue;
    seen.add(q.id); out.push(q);
  }
  return out.sort((a, b) => b.time - a.time);
}
async function relayTaiwan(request, env) {
  const headers = { ...CORS, 'Cache-Control': 'public, max-age=300' };
  if (!env?.CWA_KEY) return Response.json({ source: CWA_PAGE, quakes: [], note: 'no CWA_KEY secret set on the Worker' }, { headers });
  const cache = caches.default, key = new Request(new URL(request.url).origin + '/taiwan');
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const from = cwaTime(Date.now() - 2 * 86400e3);
    const lists = await Promise.all(CWA_FEEDS.map(async (id) => {
      const res = await fetch(`https://opendata.cwa.gov.tw/api/v1/rest/datastore/${id}?Authorization=${encodeURIComponent(env.CWA_KEY)}&format=JSON&timeFrom=${from}`);
      if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`);     // the URL holds the key: never echo it
      return parseTaiwan(await res.json());
    }));
    const seen = new Set(), quakes = lists.flat().filter(q => !seen.has(q.id) && seen.add(q.id)).sort((a, b) => b.time - a.time);
    const out = Response.json({ source: CWA_PAGE, quakes }, { headers });
    await cache.put(key, out.clone());
    return out;
  } catch (e) {
    return Response.json({ source: CWA_PAGE, quakes: [], error: String(e.message || e) }, { status: 502, headers });
  }
}

// Fetches a page, turns it into {source, quakes} with parse, and keeps the answer at Cloudflare's edge for ttl seconds,
// so the page is read and parsed at most once per period however many people have the site open.
async function relayList(request, page, parse, ttl, read = (res) => res.text()) {
  const headers = { ...CORS, 'Cache-Control': `public, max-age=${ttl}` };
  const cache = caches.default, key = new Request(new URL(request.url).origin + new URL(request.url).pathname);
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const res = await fetch(page, { headers: { 'User-Agent': 'EarthTracker (earthtracker.net)' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const out = Response.json({ source: page, quakes: parse(await read(res)) }, { headers });
    await cache.put(key, out.clone());
    return out;
  } catch (e) {
    return Response.json({ source: page, quakes: [], error: String(e.message || e) }, { status: 502, headers });
  }
}

// NOAA's tsunami warning centres: the Pacific centre (PTWC, Honolulu) and the National centre (NTWC, Palmer, Alaska). Each
// has an Atom feed with its latest bulletin; tsunami.gov doesn't let browsers read them, so they are read here.
const NOAA_FEEDS = [['PTWC', 'https://www.tsunami.gov/events/xml/PHEBAtom.xml'], ['NTWC', 'https://www.tsunami.gov/events/xml/PAAQAtom.xml']];
function parseNoaaAtom(xml, center) {
  const out = [], text = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const feedTitle = text((String(xml).match(/<feed[\s\S]*?<title>([\s\S]*?)<\/title>/) || [])[1]);
  for (const m of String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1], field = (name) => text((e.match(new RegExp(`<strong>${name}:?\\s*</strong>([\\s\\S]*?)<br`)) || [])[1]);
    const time = Date.parse((e.match(/<updated>([^<]+)<\/updated>/) || [])[1]);
    const lat = Number((e.match(/<geo:lat>([^<]+)</) || [])[1]), lon = Number((e.match(/<geo:long>([^<]+)</) || [])[1]);
    const bulletin = (e.match(/rel="alternate"[^>]*href="([^"]+)"/) || e.match(/href="([^"]+\.txt)"/) || [])[1] || '';
    if (!Number.isFinite(time)) continue;
    out.push({ center, title: feedTitle, region: text((e.match(/<title>([\s\S]*?)<\/title>/) || [])[1]), category: field('Category'),
      time, mag: parseFloat(field('Preliminary Magnitude')) || null, lat: Number.isFinite(lat) ? lat : null, lon: Number.isFinite(lon) ? lon : null,
      note: text((e.match(/<b>Note:<\/b>([\s\S]*?)<br/) || [])[1]).replace(/^\*\s*/, ''),
      url: bulletin.startsWith('https://www.tsunami.gov/') ? bulletin.trim() : 'https://www.tsunami.gov/' });
  }
  return out;
}
async function relayNoaa(request) {
  const headers = { ...CORS, 'Cache-Control': 'public, max-age=60' };
  const cache = caches.default, key = new Request(new URL(request.url).origin + '/tsunami-noaa');
  const hit = await cache.match(key);
  if (hit) return hit;
  const bulletins = [], errors = [];
  await Promise.all(NOAA_FEEDS.map(async ([center, url]) => {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'EarthTracker (earthtracker.net)' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      bulletins.push(...parseNoaaAtom(await res.text(), center));
    } catch (e) { errors.push(`${center}: ${e.message || e}`); }
  }));
  const out = Response.json({ source: 'https://www.tsunami.gov/', bulletins, ...(errors.length ? { errors } : {}) },
    { status: errors.length === NOAA_FEEDS.length ? 502 : 200, headers });
  if (errors.length < NOAA_FEEDS.length) await cache.put(key, out.clone());
  return out;
}

async function relayIceland() {
  const headers = { ...CORS, 'Cache-Control': 'public, max-age=120' };
  try {
    const res = await fetch(ICELAND_PAGE, { cf: { cacheTtl: 120, cacheEverything: true } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Response.json({ source: ICELAND_PAGE, quakes: parseIceland(await res.text()) }, { headers });
  } catch (e) {
    return Response.json({ source: ICELAND_PAGE, quakes: [], error: String(e.message || e) }, { status: 502, headers });
  }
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
    if (path === '/iceland') return relayIceland();
    if (path === '/mexico') return relayList(request, SSN_PAGE, parseMexico, 300);
    if (path === '/india') return relayIndia(request);
    if (path === '/taiwan') return relayTaiwan(request, env);
    if (path === '/tsunami-noaa') return relayNoaa(request);
    if (path === '/buoys-live') {
      const live = (await env.ANOMALY_KV.get('live', 'json')) || { generated: 0, buoys: {} };
      return Response.json(live, { headers: { ...CORS, 'Cache-Control': 'public, max-age=30' } });
    }
    if (path !== '/') {
      return new Response('Not found', { status: 404, headers: CORS });
    }

    return Response.json({ ok: true, routes: ['/dart/<station id>', '/buoys-live', '/iceland', '/mexico', '/india', '/taiwan', '/tsunami-noaa'] }, {
      headers: { ...CORS, 'Cache-Control': 'public, max-age=300' },
    });
  },

  async scheduled(event, env, ctx) {
    // Runs every minute: the tsunami fast lane, and the GitHub data workflows when they are due
    ctx.waitUntil(fastLane(env).catch(() => {}));
    const t = new Date(event.scheduledTime);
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
