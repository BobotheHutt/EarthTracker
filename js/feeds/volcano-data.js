// Volcano data for the map layer.
//  - Smithsonian Global Volcanism Program (GVP): which volcanoes are erupting, and every Holocene volcano. GVP does not allow
//    other sites to read it from a browser, so a GitHub Action (tools/build-volcanoes.mjs) republishes it every 6 hours.
//  - USGS Volcano Hazards Program: current alert levels and colour codes for US volcanoes, read directly (USGS allows it).
const GVP_URL = 'https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data-volcanoes/volcanoes.json';
const USGS_ELEVATED = 'https://volcanoes.usgs.gov/hans-public/api/volcano/getElevatedVolcanoes';
const GVP_MS = 30 * 60 * 1000, USGS_MS = 5 * 60 * 1000;
let gvp = null, usgs = null;

function cached(slot, ms, make) {
  if (slot && Date.now() - slot.at < ms) return slot;
  const s = { at: Date.now(), promise: make() };
  s.promise.then(v => { if (v === null) s.at = 0; });   // retry soon after a failure
  return s;
}

export function loadVolcanoes() {
  gvp = cached(gvp, GVP_MS, () => fetch(GVP_URL + '?t=' + Math.floor(Date.now() / 600000), { signal: AbortSignal.timeout(20000) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null));
  usgs = cached(usgs, USGS_MS, () => fetch(USGS_ELEVATED, { signal: AbortSignal.timeout(15000) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null));
  return Promise.all([gvp.promise, usgs.promise]).then(([g, u]) => {
    if (!g && !u) throw new Error('volcano sources unavailable');
    const byId = new Map((g?.all || []).map(v => [Number(v.id), v]));
    // USGS "elevated" = above normal (yellow, orange or red). They carry no coordinates, so locate them by Smithsonian volcano number.
    const elevated = (u || []).map(e => {
      const v = byId.get(Number(e.vnum));
      return v ? { id: v.id, name: e.volcano_name || v.name, lat: v.lat, lon: v.lon, country: v.country, region: v.region, type: v.type,
        color: String(e.color_code || '').toUpperCase(), level: String(e.alert_level || '').toUpperCase(), observatory: e.obs_fullname,
        sent: e.sent_utc, url: e.notice_url } : null;
    }).filter(Boolean);
    return { ongoing: g?.ongoing || [], all: g?.all || [], elevated, gvpOk: !!g, usgsOk: !!u };
  });
}
