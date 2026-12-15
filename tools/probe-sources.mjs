const H = { headers: { 'User-Agent': 'Mozilla/5.0 (EarthTracker source check)' } };
const raw = async (u, key, n = 3500) => { const r = await fetch(u, H); const t = await r.text(); const i = t.indexOf(key);
  console.log(`\n===== ${u} ${r.status} len ${t.length} charset ${r.headers.get('content-type')}\n` + t.slice(i, i + n)); return t; };
const ph = await raw('https://earthquake.phivolcs.dost.gov.ph/', 'Date - Time', 4000);
console.log('\n--- PH tail of table:', ph.slice(ph.lastIndexOf('</table>') - 1500, ph.lastIndexOf('</table>') + 20));
const mx = await raw('http://www.ssn.unam.mx/sismicidad/ultimos-utc/', 'epiData1d', 2500);
const j = mx.indexOf('<tbody'); console.log('\n--- MX tbody:', mx.slice(j, j + 3000));
