// Builds magnetometers.json for the map's worldwide magnetometer layer, from INTERMAGNET observatories served by the
// British Geological Survey (BGS) "GIN" service. BGS does not allow other sites to read it from a browser, so this runs on
// GitHub (.github/workflows/magnetometers.yml) and publishes the result to the "data-magnetometers" branch.
// Per observatory: the change in the horizontal magnetic field (H, nanoteslas) over the newest hour of data, plus a short
// series for the card. Most observatories report with a delay of one to a few hours, so each entry says how old its data is.
import { writeFileSync } from 'node:fs';

const GIN = 'https://imag-data.bgs.ac.uk/GIN_V1/GINServices';
const OUT = process.argv[2] || 'magnetometers.json';
const WINDOW_MIN = 60;                 // "change over the last hour" = newest 60 one-minute values
const MISSING = 88888;                 // INTERMAGNET fill values are 88888 / 99999

// A few GitHub machines can't reach BGS at all: they get no answer for minutes while other machines at the same moment
// connect fine (tested with 20 machines at once, three rounds). Waiting on such a machine doesn't help, so when the first
// request fails after a short retry this gives up (exit code 75) and the workflow (data-job.yml) runs again on another machine.
// `waits` are the pauses before each retry, in seconds.
async function getJson(params, waits = [2, 4]) {
  const url = `${GIN}?${new URLSearchParams({ format: 'json', ...params })}`;
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      if (i >= waits.length) throw e;
      console.log(`BGS did not answer (${e.cause?.code || e.message}); trying again in ${waits[i]} s`);
      await new Promise(r => setTimeout(r, waits[i] * 1000));
    }
  }
}

const UNREACHABLE = 75;
let capabilities;
try { capabilities = await getJson({ Request: 'GetCapabilities' }, [10, 20]); }
catch (e) { console.error(`BGS can't be reached from this machine (${e.cause?.code || e.message})`); process.exit(UNREACHABLE); }
const cap = capabilities.ObservatoryList
  .filter(o => !/closed|no longer/i.test(o.Name));
const start = new Date(Math.floor((Date.now() - 24 * 3600e3) / 60000) * 60000).toISOString().slice(0, 19) + 'Z';   // must be on a whole minute

const ok = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < MISSING;

async function one(o) {
  const d = await getJson({ Request: 'GetData', testObsy: '0', observatoryIagaCode: o.IagaCode, dataStartDate: start, dataDuration: '1',
    publicationState: 'best-avail', samplesPerDay: 'minute', orientation: 'XYZF' });
  const t = d.datetime || [];
  let h;                                // horizontal intensity per minute
  if (d.X && d.Y) h = t.map((_, i) => (ok(d.X[i]) && ok(d.Y[i]) ? Math.hypot(d.X[i], d.Y[i]) : null));
  else if (d.H) h = t.map((_, i) => (ok(d.H[i]) ? d.H[i] : null));
  else return null;
  const pts = [];
  h.forEach((v, i) => { if (v !== null) pts.push([Date.parse(t[i]), v]); });
  if (pts.length < 20) return null;
  const win = pts.slice(-WINDOW_MIN);
  if (win.at(-1)[0] - win[0][0] > 3 * 3600e3) return null;      // gaps too big: not one coherent hour
  const base = win[0][1];
  const info = d['@info'] || {};
  const lon = Number(o.Longitude) > 180 ? Number(o.Longitude) - 360 : Number(o.Longitude);
  return {
    code: o.IagaCode, name: o.Name.replace(/\s*\(.*\)\s*$/, ''), lat: Number(o.Latitude), lon,
    institute: info.institute || '', latest: new Date(win.at(-1)[0]).toISOString(),
    delta: Math.round((win.at(-1)[1] - base) * 100) / 100,
    series: win.filter((_, i) => i % 3 === 0 || i === win.length - 1).map(([, v]) => Math.round((v - base) * 10) / 10)
  };
}

const results = [], failed = [];
let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < cap.length) {
    const o = cap[next++];
    try { const r = await one(o); (r ? results : failed).push(r || o.IagaCode); }
    catch { failed.push(o.IagaCode); }
  }
}));

results.sort((a, b) => a.code.localeCompare(b.code));
if (results.length < 30) { console.error(`Suspicious result (${results.length} observatories), not publishing`); process.exit(1); }
writeFileSync(OUT, JSON.stringify({ generated: Date.now(), stations: results }));
console.log(`magnetometers.json: ${results.length} observatories with fresh data; ${failed.length} without (${failed.join(' ')})`);
