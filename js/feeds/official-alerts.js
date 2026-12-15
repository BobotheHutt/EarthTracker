// Official volcano and tsunami alerts from national agencies, read in their own languages and put into plain English.
// Plain functions with no DOM and no imports, so they run in the page, in the volcano job on GitHub (Indonesia) and in tests.
//
//   Japan (JMA, 気象庁): eruption warnings (噴火警報・予報) for each of its 111 watched volcanoes, and tsunami warnings,
//     advisories and forecasts (津波警報・注意報・予報). Both are JSON files the page can read directly.
//   Indonesia (PVMBG, the volcano service of Badan Geologi, on its MAGMA site): the activity level (Level I-IV) of every
//     watched volcano. A web page, not a data file, so the volcano job reads it (tools/build-volcanoes.mjs).
//   Indonesia (BMKG): its own call on whether each M5+ quake can cause a tsunami ("Potensi"). JSON, read by the page.
//   NOAA's two tsunami warning centres: their latest bulletins, through our Worker (tsunami.gov doesn't let browsers read
//     its feeds); the parser lives in worker/index.js.

export const JMA_VOLCANO_LIST = 'https://www.jma.go.jp/bosai/volcano/const/volcano_list.json';
export const JMA_VOLCANO_WARNINGS = 'https://www.jma.go.jp/bosai/volcano/data/warning.json';
export const JMA_VOLCANO_PAGE = 'https://www.jma.go.jp/bosai/map.html#contents=volcano';
export const JMA_TSUNAMI = 'https://www.jma.go.jp/bosai/tsunami/data/list.json';
export const JMA_TSUNAMI_PAGE = 'https://www.jma.go.jp/bosai/map.html#contents=tsunami';
export const MAGMA_LEVELS = 'https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas';
export const BMKG_M5 = 'https://www.bmkg.go.id/publik/gempa/m5';
export const BMKG_PAGE = 'https://www.bmkg.go.id/gempabumi/gempabumi-terkini';

const DIGITS = { '１': 1, '２': 2, '３': 3, '４': 4, '５': 5, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };
// JMA's eruption alert levels (噴火警戒レベル), and the warnings for volcanoes that have no levels
const JMA_LEVELS = {
  2: ['Level 2: keep away from the crater', 'YELLOW'],
  3: ['Level 3: do not climb the volcano', 'ORANGE'],
  4: ['Level 4: elderly and vulnerable people evacuate', 'RED'],
  5: ['Level 5: evacuate', 'RED']
};
const JMA_NO_LEVEL = [
  [/居住地域厳重警戒|居住地域危険/, 'Danger to where people live', 'RED'],
  [/入山危険/, 'Danger on the mountain', 'ORANGE'],
  [/火口周辺危険/, 'Danger near the crater', 'YELLOW'],
  [/周辺海域警戒/, 'Danger in the sea around the volcano', 'YELLOW'],
  [/海上警報/, 'Warning to ships nearby', 'YELLOW']
];
const JMA_CHANGE = { 引上げ: 'raised', 引下げ: 'lowered', 継続: 'unchanged', 切替: 'changed', 発表: 'issued' };

// warning.json + volcano_list.json -> the volcanoes Japan currently warns about (above level 1), with coordinates.
export function parseJmaVolcanoes(warnings, list) {
  const where = new Map((list || []).map(v => [String(v.code), v]));
  const out = [];
  for (const e of warnings || []) {
    for (const info of e.volcanoInfos || []) {
      if (info.type !== '噴火警報・予報（対象火山）') continue;
      for (const it of info.items || []) {
        if (it.condition === '解除') continue;
        const name = String(it.name || '');
        const lv = DIGITS[(name.match(/レベル([１-５1-5])/) || [])[1]];
        const pick = lv ? JMA_LEVELS[lv] : JMA_NO_LEVEL.find(([re]) => re.test(name))?.slice(1);
        if (!pick) continue;                         // level 1 or "note that it is active": normal
        for (const a of it.areas || []) {
          const v = where.get(String(a.code)), lat = Number(v?.latlon?.[0]), lon = Number(v?.latlon?.[1]);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
          out.push({ key: String(a.code), name: v.name_en || a.name, nameLocal: v.name_jp || a.name, lat, lon,
            level: pick[0], levelLocal: name, color: pick[1], change: JMA_CHANGE[it.condition] || '', sent: e.reportDatetime });
        }
      }
    }
  }
  return out;
}

// Indonesia's activity levels (Tingkat Aktivitas) and what each means, as PVMBG describes them
const MAGMA_LEVELS_EN = {
  4: ['Level IV (Awas): erupting or about to', 'RED'],
  3: ['Level III (Siaga): activity rising clearly, may erupt', 'ORANGE'],
  2: ['Level II (Waspada): activity above normal', 'YELLOW']
};
const ROMAN = { I: 1, II: 2, III: 3, IV: 4 };

// The MAGMA levels page -> [{name, province, level (1-4), word}] in the page's order. The page lists the volcanoes under each
// level heading: "Level III (Siaga)" then rows like "Merapi - Daerah Istimewa Yogyakarta dan Jawa Tengah <a ...>".
export function parseMagma(html) {
  const out = [];
  const s = String(html).replace(/<script[\s\S]*?<\/script>/gi, '');
  const at = s.indexOf('Daftar Tingkat Aktivitas');
  const re = /Level (IV|III|II|I) \((\w+)\)|<td>\s*([^<>]+?)\s+-\s+([^<>]+?)\s*<a\s/g;
  let level = 0, word = '';
  for (const m of s.slice(Math.max(0, at)).matchAll(re)) {
    if (m[1]) { level = ROMAN[m[1]]; word = m[2]; continue; }
    if (level) out.push({ name: m[3].replace(/\s+/g, ' ').trim(), province: m[4].replace(/\s+/g, ' ').trim(), level, word });
  }
  return out;
}

// MAGMA names that differ from the Smithsonian's
const MAGMA_ALIASES = {
  anakkrakatau: 'krakatau', anakranakah: 'ranakah', bromo: 'tenggercaldera', lewotobilakilaki: 'lewotobi', lewotobiperempuan: 'lewotobi',
  ililewotolok: 'lewotolok', iliboleng: 'iliboleng', iliwerung: 'iliwerung', lokon: 'lokonempung', rokatenda: 'paluweh',
  dieng: 'diengvolcaniccomplex', gede: 'gedepangrango', burnitelong: 'telongburni', peutsague: 'peuetsague', sorikmarapi: 'sorikmarapi',
  arjunowelirang: 'arjunowelirang', tandikat: 'tandikatsinggalang', singgalang: 'tandikatsinggalang', ijen: 'ijen', ibu: 'ibu',
  kiebesi: 'kiebesi', una: 'colo', unauna: 'colo', ciremai: 'ciremai', cereme: 'ciremai', karangetang: 'karangetang', banuawuhu: 'banuawuhu'
};
// rough province centres, to choose between volcanoes of the same name (Sumbing is in both Sumatra and Java)
const PROVINCE_CENTRES = [
  [/aceh/i, 4.5, 96.5], [/sumatera utara/i, 2.2, 99.2], [/sumatera barat/i, -0.8, 100.6], [/jambi/i, -1.9, 102.5], [/bengkulu/i, -3.6, 102.4],
  [/sumatera selatan/i, -3.8, 103.9], [/lampung/i, -5.3, 105.1], [/banten/i, -6.4, 106.1], [/jawa barat/i, -7.0, 107.6],
  [/jawa tengah|yogyakarta/i, -7.4, 110.2], [/jawa timur/i, -7.9, 112.6], [/bali/i, -8.4, 115.2], [/nusa tenggara barat/i, -8.6, 117.4],
  [/nusa tenggara timur/i, -8.6, 121.5], [/sulawesi utara/i, 1.5, 125.0], [/sulawesi tengah|gorontalo/i, -0.6, 121.5],
  [/maluku utara/i, 1.2, 127.7], [/maluku/i, -4.5, 129.9]
];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');

// Finds the Smithsonian volcano for a MAGMA entry: by alias or exact name, else a name that contains the other; ties are
// broken by the province. Returns the Smithsonian record or null.
export function matchMagma(entry, gvpAll) {
  const ind = (gvpAll || []).filter(v => v.country === 'Indonesia' || /Indonesia/.test(v.country || ''));
  const n = norm(entry.name), want = MAGMA_ALIASES[n] || n;
  let c = ind.filter(v => norm(v.name) === want);
  if (!c.length) c = ind.filter(v => { const g = norm(v.name); return g.length >= 3 && (g.includes(want) || want.includes(g)); });
  if (c.length <= 1) return c[0] || null;
  const p = PROVINCE_CENTRES.find(([re]) => re.test(entry.province));
  if (!p) return c[0];
  return c.slice().sort((a, b) => Math.hypot(a.lat - p[1], a.lon - p[2]) - Math.hypot(b.lat - p[1], b.lon - p[2]))[0];
}

// MAGMA entries + Smithsonian list -> the elevated Indonesian volcanoes (Level II and up), with coordinates. Unmatched names
// are returned separately so the job can report them.
export function magmaElevated(entries, gvpAll) {
  const list = [], unmatched = [];
  for (const e of entries) {
    if (e.level < 2) continue;
    const v = matchMagma(e, gvpAll);
    if (!v) { unmatched.push(e.name); continue; }
    const [level, color] = MAGMA_LEVELS_EN[e.level];
    const rec = { id: v.id, name: e.name, province: e.province, lat: v.lat, lon: v.lon, rank: e.level, level, levelLocal: `Level ${e.level} (${e.word})`, color };
    // two MAGMA peaks can be one Smithsonian volcano (Lewotobi Laki-laki and Perempuan): keep the higher level
    const i = list.findIndex(x => x.id === v.id);
    if (i < 0) list.push(rec);
    else if (rec.rank > list[i].rank) list[i] = rec;
    else if (rec.rank === list[i].rank) list[i] = { ...list[i], name: `${list[i].name} and ${rec.name}` };
  }
  return { list, unmatched };
}

// Japan's tsunami messages (list.json) -> the latest message for each event in the last `hours`, with its most serious kind.
//   major warning (大津波警報), warning (津波警報), advisory (津波注意報), forecast (津波予報: slight sea-level change at most)
const JMA_TSUNAMI_KINDS = [
  [/大津波警報/, 'major warning', 'Major tsunami warning'], [/津波警報/, 'warning', 'Tsunami warning'],
  [/津波注意報/, 'advisory', 'Tsunami advisory'], [/津波予報/, 'forecast', 'Tsunami forecast: slight sea-level change at most']
];
export function parseJmaTsunami(list, now = Date.now(), hours = 24) {
  const latest = new Map();
  for (const e of list || []) {
    const t = Date.parse(e.rdt);
    if (!Number.isFinite(t) || now - t > hours * 3600e3) continue;
    const cur = latest.get(e.eid);
    if (!cur || t > Date.parse(cur.rdt)) latest.set(e.eid, e);
  }
  const out = [];
  for (const e of latest.values()) {
    const kinds = (e.kind || []).map(k => k.kind || '').join(' ') + ' ' + (e.ttl || '');
    const k = JMA_TSUNAMI_KINDS.find(([re]) => re.test(kinds));
    const cancelled = /取消|解除/.test(`${e.ift} ${e.ttl}`);
    const cod = String(e.cod || '').match(/^([+-][\d.]+)([+-][\d.]+)/);
    out.push({ agency: 'JMA', time: Date.parse(e.rdt), quakeTime: Date.parse(e.at), place: e.en_anm || e.anm || '', mag: Number(e.mag) || null,
      lat: cod ? Number(cod[1]) : null, lon: cod ? Number(cod[2]) : null,
      severity: cancelled ? 'cancelled' : (k ? k[1] : 'forecast'), title: cancelled ? 'Tsunami messages cancelled' : (k ? k[2] : e.en_ttl || 'Tsunami information'),
      url: JMA_TSUNAMI_PAGE });
  }
  return out.sort((a, b) => b.time - a.time);
}

// BMKG's M5+ list -> quakes in the last `hours` with BMKG's tsunami call: 'none' (Tidak berpotensi tsunami) or 'possible'
// (Berpotensi tsunami). Other remarks (felt reports) are left out.
export function parseBmkg(json, now = Date.now(), hours = 24) {
  let g = json?.Infogempa?.gempa || [];
  if (!Array.isArray(g)) g = [g];
  return g.map(q => {
    const time = Date.parse(q.DateTime), [lat, lon] = String(q.Coordinates || '').split(',').map(Number), p = String(q.Potensi || '');
    const severity = /tidak berpotensi/i.test(p) ? 'none' : /berpotensi tsunami/i.test(p) ? 'possible' : null;
    return { agency: 'BMKG', time, quakeTime: time, lat, lon, mag: Number(q.Magnitude) || null, depth: parseFloat(q.Kedalaman) || null,
      place: String(q.Wilayah || ''), severity, title: severity === 'possible' ? 'May cause a tsunami' : 'No tsunami expected', remark: p, url: BMKG_PAGE };
  }).filter(q => q.severity && Number.isFinite(q.time) && now - q.time <= hours * 3600e3);
}

// NOAA's bulletin categories, most serious first (the Worker passes them on as NOAA writes them)
const NOAA_SEVERITY = [[/warning/i, 'warning'], [/threat/i, 'warning'], [/advisory/i, 'advisory'], [/watch/i, 'advisory'],
  [/cancel/i, 'cancelled'], [/information/i, 'information']];
export function noaaSeverity(category) { return (NOAA_SEVERITY.find(([re]) => re.test(category || '')) || [null, 'information'])[1]; }

// The official messages worth showing, most serious first, and whether any is a warning in force.
//   warning: a tsunami warning or threat (NOAA), a tsunami warning or major warning (JMA), or BMKG says a tsunami is possible
//   advisory: an advisory or watch (NOAA), a tsunami advisory (JMA)
//   information: NOAA information statements, JMA forecasts (slight sea-level change), BMKG's "no tsunami" calls
const RANK = { 'major warning': 0, warning: 1, possible: 1, advisory: 2, forecast: 3, information: 3, none: 4, cancelled: 5 };
export function officialSummary(items) {
  const list = (items || []).filter(Boolean).sort((a, b) => (RANK[a.severity] ?? 9) - (RANK[b.severity] ?? 9) || b.time - a.time);
  const warning = list.some(x => (RANK[x.severity] ?? 9) <= 1), advisory = list.some(x => RANK[x.severity] === 2);
  return { list, warning, advisory };
}
