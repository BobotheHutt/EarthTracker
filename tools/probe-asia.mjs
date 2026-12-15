// Temporary, round 4: NCS table rows and a small fixture.
const r = await fetch('https://riseq.seismo.gov.in/riseq/earthquake/recent_earthquake', { headers: { 'User-Agent': 'EarthTracker probe' } });
const nc = await r.text();
const rows = [...nc.matchAll(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*?earthquake\/event\/[\s\S]*?<\/tr>/g)];
console.log('rows with event links', rows.length);
for (const m of rows.slice(0, 3)) console.log('ROW ' + m[0].replace(/\s+/g, ' '));
console.log('LAST ROW ' + rows.at(-1)?.[0].replace(/\s+/g, ' '));
const i = nc.indexOf('var json_'); console.log('VAR ' + nc.slice(i, i + 900));
const j = nc.indexOf(']', nc.indexOf('"features"', i)); console.log('END ' + nc.slice(j - 300, j + 200).replace(/\s+/g, ' '));
// other var json_ blocks?
console.log('vars', [...nc.matchAll(/var (json_\w+)/g)].map(m => m[1]).join(' '));
