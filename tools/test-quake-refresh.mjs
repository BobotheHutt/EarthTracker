// Checks the quake refresh (seismic-feeds.js): whole day on the first load and every 15 minutes, the last hour in between,
// merged in by id; a failing catalogue keeps its last good list. Fake fetch and clock, no network.
// Run: node tools/test-quake-refresh.mjs
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); if (!c) fails++; };

let clock = Date.UTC(2026, 11, 15, 12, 0, 0);
const realNow = Date.now; Date.now = () => clock;
const calls = [];
let usgsDay = [], usgsHour = [], usgsDown = false;
const feat = (id, mag, minsAgo) => ({ id, geometry: { coordinates: [-120, 36, 5] }, properties: { mag, place: id, time: clock - minsAgo * 60e3, url: '' } });
globalThis.fetch = async (url) => {
  url = String(url); calls.push(url);
  const json = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
  if (url.includes('all_day')) return usgsDown ? { ok: false, status: 503 } : json({ features: usgsDay });
  if (url.includes('all_hour')) return usgsDown ? { ok: false, status: 503 } : json({ features: usgsHour });
  if (url.includes('seismicportal') || url.includes('ingv') || url.includes('geonet')) return json({ features: [] });
  return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
};
const origWarn = console.warn; console.warn = () => {};
const { fetchUSGSData } = await import('../js/feeds/seismic-feeds.js');
const ids = (qs) => qs.filter(q => q.source === 'USGS').map(q => `${q.id}:${q.mag}`).sort().join(',');
const usgsCalls = () => { const c = calls.filter(u => u.includes('earthquake.usgs.gov')); calls.length = 0; return c.map(u => u.match(/all_\w+/)[0]); };

// 1. first load: the whole day
usgsDay = [feat('a', 1.2, 300), feat('b', 2.0, 30)];
let qs = await fetchUSGSData();
ok(usgsCalls().join() === 'all_day' && ids(qs) === 'a:1.2,b:2', `first load fetches the day: ${ids(qs)}`);
ok(qs.find(q => q.id === 'a')?.cats?.USGS === 1.2, 'merged as before (cats)');

// 2. a minute later: only the last hour, merged in; a revision replaces the old record
clock += 60e3;
usgsHour = [feat('b', 2.3, 31), feat('c', 0.8, 2)];
qs = await fetchUSGSData();
ok(usgsCalls().join() === 'all_hour' && ids(qs) === 'a:1.2,b:2.3,c:0.8', `next minute fetches the hour and merges: ${ids(qs)}`);
const q = qs.find(x => x.id === 'a');
ok(Math.abs(q.ageSec - 301 * 60) < 1, `ages brought up to date: ${q.ageSec / 60} min`);

// 3. USGS down: the last good list stays
clock += 60e3; usgsDown = true;
qs = await fetchUSGSData();
ok(ids(qs) === 'a:1.2,b:2.3,c:0.8', `USGS down: last list kept: ${ids(qs)}`);
usgsDown = false; usgsCalls();

// 4. quakes older than a day drop off
clock += 20 * 3600e3 + 30 * 60e3;   // 'a' is now 24 h 33 min old
usgsHour = [];
qs = await fetchUSGSData();
ok(!ids(qs).includes('a:'), `older than a day dropped: ${ids(qs)}`);
ok(usgsCalls().join() === 'all_day', 'a full refresh again once 15 minutes have passed');

// 5. the full refresh replaces the list: a quake USGS deleted is gone
usgsDay = [feat('d', 3.1, 10)];
clock += 15 * 60e3;
qs = await fetchUSGSData();
ok(usgsCalls().join() === 'all_day' && ids(qs) === 'd:3.1', `full refresh replaces the list: ${ids(qs)}`);
clock += 60e3; usgsHour = [];
qs = await fetchUSGSData();
// EMSC and INGV: quick refreshes ask for one hour, not a day
const emsc = calls.filter(u => u.includes('seismicportal')).pop() || '';
ok(usgsCalls().join() === 'all_hour', 'and the next minute is quick again');
const start = Date.parse(emsc.match(/start=([^&]+)/)?.[1] + 'Z');
ok(Math.abs(clock - start - 3600e3) < 2000, `EMSC quick refresh asks for the last hour (${((clock - start) / 60e3).toFixed(0)} min)`);

Date.now = realNow; console.warn = origWarn;
console.log(fails ? `\n${fails} failed` : '\nquake refresh: all checks passed');
process.exit(fails ? 1 : 0);
