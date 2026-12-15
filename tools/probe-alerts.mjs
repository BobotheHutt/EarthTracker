// Temporary: structure of MAGMA's level table and NOAA's tsunami feeds.
const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0 (EarthTracker probe)' } }); return [r, await r.text()]; };
{
  const [, h] = await get('https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas');
  const i = h.indexOf('Daftar Tingkat Aktivitas');
  console.log('### MAGMA table html\n' + h.slice(i, i + 7000));
  const links = [...h.matchAll(/href="([^"]+)"[^>]*>([^<]*)</g)].filter(m => /gunung|laporan|var/i.test(m[1])).slice(0, 30);
  console.log('### MAGMA links\n' + links.map(m => m[1] + ' | ' + m[2].trim()).join('\n'));
}
for (const u of ['https://www.tsunami.gov/events/xml/PHEBAtom.xml', 'https://www.tsunami.gov/events/xml/PAAQAtom.xml']) {
  const [, x] = await get(u); console.log('### ' + u + '\n' + x);
}
{ const [r, x] = await get('https://www.bmkg.go.id/publik/gempa/dirasakan'); console.log(`### BMKG dirasakan HTTP ${r.status} ${r.headers.get('access-control-allow-origin')}\n` + x.slice(0, 800)); }
