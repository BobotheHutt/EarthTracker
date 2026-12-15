// Volcano data for the map layer.
//  - Smithsonian Global Volcanism Program (GVP): which volcanoes are erupting, and every Holocene volcano. GVP does not allow
//    other sites to read it from a browser, so a GitHub Action (tools/build-volcanoes.mjs) republishes it every 6 hours.
//  - USGS Volcano Hazards Program: current alert levels and colour codes for US volcanoes, read directly (USGS allows it).
//  - GeoNet: New Zealand's volcanic alert levels. JMA: Japan's eruption warnings (噴火警報), read directly.
//  - PVMBG (MAGMA Indonesia): Indonesia's activity levels, read by the same GitHub job and published with the Smithsonian file.
//  The parsing of the Japanese and Indonesian sources is in official-alerts.js.
import { isFresh } from '../util.js';
import { JMA_VOLCANO_LIST, JMA_VOLCANO_WARNINGS, JMA_VOLCANO_PAGE, MAGMA_LEVELS, parseJmaVolcanoes } from './official-alerts.js';
const GVP_URL = 'https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data-volcanoes/volcanoes.json';
const USGS_ELEVATED = 'https://volcanoes.usgs.gov/hans-public/api/volcano/getElevatedVolcanoes';
const GEONET_VOLCANOES = 'https://api.geonet.org.nz/volcano/val';
const NZ_COLORS = { GREEN: 'GREEN', YELLOW: 'YELLOW', ORANGE: 'ORANGE', RED: 'RED' };
const GVP_MS = 30 * 60 * 1000, USGS_MS = 5 * 60 * 1000, DAY_MS = 86400e3;
let gvp = null, usgs = null, nz = null, jmaList = null, jma = null;

function cached(slot, ms, make) {
  if (slot && isFresh(slot.at, ms)) return slot;
  const s = { at: Date.now(), promise: make() };
  s.promise.then(v => { if (v === null) s.at = 0; });   // retry soon after a failure
  return s;
}

export function loadVolcanoes() {
  gvp = cached(gvp, GVP_MS, () => fetch(GVP_URL + '?t=' + Math.floor(Date.now() / 600000), { signal: AbortSignal.timeout(20000) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null));
  usgs = cached(usgs, USGS_MS, () => fetch(USGS_ELEVATED, { signal: AbortSignal.timeout(15000) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null));
  nz = cached(nz, USGS_MS, () => fetch(GEONET_VOLCANOES, { signal: AbortSignal.timeout(15000) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null));
  jmaList = cached(jmaList, DAY_MS, () => fetch(JMA_VOLCANO_LIST, { signal: AbortSignal.timeout(15000) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null));
  jma = cached(jma, USGS_MS, () => fetch(JMA_VOLCANO_WARNINGS, { signal: AbortSignal.timeout(15000) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null));
  return Promise.all([gvp.promise, usgs.promise, nz.promise, jmaList.promise, jma.promise]).then(([g, u, n, jl, jw]) => {
    if (!g && !u && !n && !jw) throw new Error('volcano sources unavailable');
    const byId = new Map((g?.all || []).map(v => [Number(v.id), v]));
    // USGS "elevated" = above normal (yellow, orange or red). They carry no coordinates, so locate them by Smithsonian volcano number.
    const elevated = (u || []).map(e => {
      const v = byId.get(Number(e.vnum));
      return v ? { id: v.id, name: e.volcano_name || v.name, lat: v.lat, lon: v.lon, country: v.country, region: v.region, type: v.type,
        color: String(e.color_code || '').toUpperCase(), level: String(e.alert_level || '').toUpperCase(), observatory: e.obs_fullname,
        sent: e.sent_utc, url: e.notice_url } : null;
    }).filter(Boolean);
    // New Zealand (GeoNet): alert level 0-5 and a colour code for each of its watched volcanoes. Level 1 and up shows as elevated;
    // level 0 is attached to the matching grey Smithsonian triangle (nearest one within 15 km) so its card can say "no unrest".
    const nzList = (n?.features || []).map(f => {
      const p = f.properties || {}, [lon, lat] = f.geometry?.coordinates || [];
      return Number.isFinite(lat) && Number.isFinite(lon) ? { key: p.volcanoID, name: p.volcanoTitle, lat, lon, level: Number(p.level) || 0,
        color: NZ_COLORS[String(p.acc || '').toUpperCase()] || 'GREEN', activity: p.activity, hazards: p.hazards } : null;
    }).filter(Boolean);
    const near = (v) => (g?.all || []).map(a => ({ a, d: Math.hypot((a.lat - v.lat) * 111, (a.lon - v.lon) * 111 * Math.cos(v.lat * Math.PI / 180)) }))
      .filter(x => x.d < 15).sort((x, y) => x.d - y.d)[0]?.a;
    const calm = new Map();
    nzList.forEach(v => {
      const m = near(v), rec = { ...v, agency: 'GeoNet', id: m ? m.id : 'nz-' + v.key, country: 'New Zealand', type: m?.type, region: m?.region,
        observatory: 'GeoNet (GNS Science)', url: 'https://www.geonet.org.nz/volcano/' + encodeURIComponent(v.key) };
      if (v.level >= 1) elevated.push({ ...rec, level: 'LEVEL ' + v.level });
      else if (m) calm.set(Number(m.id), rec);
    });
    // Japan (JMA): every volcano it currently warns about above level 1, placed by JMA's own coordinates and matched to the
    // nearest Smithsonian volcano (within 15 km) so the two cards are one
    const jpList = jw && jl ? parseJmaVolcanoes(jw, jl) : [];
    jpList.forEach(v => {
      const m = near(v);
      elevated.push({ ...v, agency: 'JMA', id: m ? m.id : 'jp-' + v.key, name: v.name, country: 'Japan', type: m?.type, region: m?.region,
        observatory: 'Japan Meteorological Agency (気象庁)', activity: `JMA's wording: ${v.levelLocal}${v.change ? ` (${v.change})` : ''}`,
        sent: Number.isFinite(Date.parse(v.sent)) ? new Date(v.sent).toISOString() : '', url: JMA_VOLCANO_PAGE });
    });
    // Indonesia (PVMBG): Level II and up, already placed on the Smithsonian volcanoes by the GitHub job
    const idList = g?.indonesia?.list || [];
    idList.forEach(v => {
      const m = byId.get(Number(v.id));
      elevated.push({ ...v, agency: 'PVMBG', country: 'Indonesia', type: m?.type, region: m?.region, observatory: 'PVMBG, Badan Geologi (MAGMA Indonesia)',
        activity: `PVMBG's wording: ${v.levelLocal}`, sent: '', url: MAGMA_LEVELS });
    });
    return { ongoing: g?.ongoing || [], all: g?.all || [], elevated, calm, gvpOk: !!g, usgsOk: !!u, nzOk: !!n, jmaOk: !!jw, idOk: !!g?.indonesia };
  });
}
