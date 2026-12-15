// Temporary: how much history each agency serves, and how big a year is.
const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
const now = Date.now(), yr = now - 365 * 864e5, mo = now - 30 * 864e5;
async function count(name, base, start, extra = '') {
  const t0 = Date.now();
  try {
    const r = await fetch(`${base}/query?format=text&starttime=${iso(start)}&endtime=${iso(now)}${extra}`, { signal: AbortSignal.timeout(240000) });
    const t = await r.text(); const rows = t.split('\n').filter(l => l && l[0] !== '#');
    const m = rows.map(l => parseFloat(l.split('|')[10])).filter(Number.isFinite);
    const first = rows.map(l => l.split('|')[1]).sort()[0];
    console.log(`${name} ${start === yr ? 'year' : 'month'}: HTTP ${r.status}, ${rows.length} quakes, earliest ${first}, below M1 ${m.filter(x => x < 1).length}, ${(t.length / 1e6).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s ${t.slice(0, 200).includes('rror') ? t.slice(0, 200) : ''}`);
  } catch (e) { console.log(`${name}: ERROR ${e.cause?.code || e.message} after ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
}
await count('INGV', 'https://webservices.ingv.it/fdsnws/event/1', mo);
await count('GeoNet', 'https://service.geonet.org.nz/fdsnws/event/1', mo);
await count('France', 'https://api.franceseisme.fr/fdsnws/event/1', yr);
await count('Switzerland', 'https://eida.ethz.ch/fdsnws/event/1', yr);
await count('Netherlands', 'https://rdsa.knmi.nl/fdsnws/event/1', yr);
await count('Canada', 'https://earthquakescanada.nrcan.gc.ca/fdsnws/event/1', yr);
await count('Greece', 'https://eida.gein.noa.gr/fdsnws/event/1', mo);
await count('EMSC', 'https://www.seismicportal.eu/fdsnws/event/1', mo, '&limit=20000');
// JMA: which daily hypocenter files exist going back
for (const daysBack of [3, 7, 14, 30, 60, 120, 200, 365, 400]) {
  const d = new Date(now - daysBack * 864e5 + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
  const r = await fetch(`https://www.jma.go.jp/bosai/hypo/data/${d.slice(0, 4)}/${d.slice(4, 6)}/hypo${d}.geojson`);
  const n = r.ok ? (await r.json()).features.length : 0;
  console.log(`JMA ${daysBack} days back (${d}): HTTP ${r.status}, ${n} quakes`);
}
