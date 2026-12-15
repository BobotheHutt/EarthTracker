// Checks the official volcano and tsunami parsers (js/feeds/official-alerts.js, worker/index.js parseNoaaAtom) and how the
// Tsunamis tab weighs official messages (js/analysis/tsunami-summary.js). Fixtures are real answers saved in Dec 2026 plus
// made-up cases for what wasn't happening then (a warning, a cancellation). Run: node tools/test-alerts.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import { parseJmaVolcanoes, parseMagma, magmaElevated, matchMagma, parseJmaTsunami, parseBmkg, noaaSeverity, officialSummary } from '../js/feeds/official-alerts.js';
import { summarize } from '../js/analysis/tsunami-summary.js';

let fails = 0;
const ok = (c, msg) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); if (!c) fails++; };
const fx = (f) => fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-15T18:00:00Z');

// 1. Japan's eruption warnings (warning.json as JMA publishes it; volcano_list.json entries as published)
{
  const list = [
    { code: '503', latlon: ['32.884', '131.104'], name_jp: '阿蘇山', name_en: 'Asosan' },
    { code: '506', latlon: ['31.593', '130.657'], name_jp: '桜島', name_en: 'Sakurajima' },
    { code: '329', latlon: ['24.754', '141.290'], name_jp: '硫黄島', name_en: 'Ioto' },
    { code: '324', latlon: ['31.440', '140.050'], name_jp: '須美寿島', name_en: 'Sumisujima' },
    { code: '113', latlon: ['42.063', '140.681'], name_jp: '北海道駒ヶ岳', name_en: 'Hokkaido-Komagatake' }
  ];
  const w = (dt, name, code, cond, area) => ({ reportDatetime: dt, eventId: area, areas: ['x'], volcanoInfos: [
    { type: '噴火警報・予報（対象火山）', items: [{ name, code, lastCode: code, condition: cond, areas: [{ name: 'x', code: area }] }] },
    { type: '噴火警報・予報（対象市町村等）', items: [{ name: '火口周辺警報', code: '02', condition: '切替', areas: [{ name: 'y', code: '9999999' }] }] }] });
  const warnings = [
    w('2026-09-01T16:00:00+09:00', 'レベル２（火口周辺規制）', '12', '引下げ', '503'),
    w('2022-07-27T20:00:00+09:00', 'レベル３（入山規制）', '13', '引下げ', '506'),
    w('2007-12-01T10:01:00+09:00', '火口周辺危険', '22', '継続', '329'),
    w('2024-09-19T11:00:00+09:00', '周辺海域警戒', '36', '引上げ', '324'),
    w('2026-10-02T07:30:00+09:00', 'レベル１（活火山であることに留意）', '11', '引下げ', '113'),
    w('2026-10-02T07:30:00+09:00', 'レベル２（火口周辺規制）', '12', '継続', '999')   // not in the list: no coordinates
  ];
  const v = parseJmaVolcanoes(warnings, list), by = Object.fromEntries(v.map(x => [x.name, x]));
  ok(v.length === 4, `4 volcanoes above level 1 with coordinates: ${v.map(x => x.name).join(', ')}`);
  ok(by.Asosan?.color === 'YELLOW' && /Level 2/.test(by.Asosan.level) && by.Asosan.change === 'lowered' && by.Asosan.lat === 32.884, `Aso: ${by.Asosan?.level} (${by.Asosan?.color}, ${by.Asosan?.change})`);
  ok(by.Sakurajima?.color === 'ORANGE' && /Level 3/.test(by.Sakurajima.level), `Sakurajima: ${by.Sakurajima?.level}`);
  ok(by.Ioto?.color === 'YELLOW' && by.Ioto.level === 'Danger near the crater', `Ioto (no levels): ${by.Ioto?.level}`);
  ok(by.Sumisujima?.level === 'Danger in the sea around the volcano', `Sumisujima: ${by.Sumisujima?.level}`);
  ok(!by['Hokkaido-Komagatake'], 'level 1 is normal: left out');
  ok(parseJmaVolcanoes([w('2026-12-01T00:00:00+09:00', 'レベル２（火口周辺規制）', '12', '解除', '503')], list).length === 0, 'a lifted warning is left out');
  ok(parseJmaVolcanoes(null, null).length === 0, 'no data: empty');
}

// 2. Indonesia's levels page (MAGMA)
{
  const e = parseMagma(fx('magma-levels.html'));
  ok(e.length === 9 && e.filter(x => x.level === 3).map(x => x.name).join() === 'Awu,Merapi,Semeru', `levels page: ${e.length} rows, Level III ${e.filter(x => x.level === 3).map(x => x.name)}`);
  ok(e.find(x => x.name === 'Merapi')?.province === 'Daerah Istimewa Yogyakarta dan Jawa Tengah', 'province read');
  ok(e.every(x => x.level !== 4), 'the empty Level IV row ("Tidak ada gunung api") is not a volcano');
  const gvp = [
    { id: 263250, name: 'Merapi', lat: -7.54, lon: 110.446, country: 'Indonesia' }, { id: 261140, name: 'Marapi', lat: -0.38, lon: 100.473, country: 'Indonesia' },
    { id: 261180, name: 'Sumbing', lat: -2.414, lon: 101.728, country: 'Indonesia' }, { id: 263220, name: 'Sumbing', lat: -7.3819, lon: 110.0747, country: 'Indonesia' },
    { id: 263310, name: 'Tengger Caldera', lat: -7.942, lon: 112.95, country: 'Indonesia' }, { id: 262000, name: 'Krakatau', lat: -6.1009, lon: 105.4233, country: 'Indonesia' },
    { id: 264180, name: 'Lewotobi', lat: -8.542, lon: 122.775, country: 'Indonesia' }, { id: 999, name: 'Merapi', lat: 0, lon: 0, country: 'Chile' }
  ];
  ok(matchMagma({ name: 'Merapi', province: 'Jawa Tengah' }, gvp)?.id === 263250 && matchMagma({ name: 'Marapi', province: 'Sumatera Barat' }, gvp)?.id === 261140, 'Merapi and Marapi kept apart; other countries ignored');
  ok(matchMagma({ name: 'Sumbing', province: 'Jawa Tengah' }, gvp)?.id === 263220 && matchMagma({ name: 'Sumbing', province: 'Jambi' }, gvp)?.id === 261180, 'two Sumbings: chosen by province');
  ok(matchMagma({ name: 'Bromo', province: 'Jawa Timur' }, gvp)?.id === 263310 && matchMagma({ name: 'Anak Krakatau', province: 'Lampung' }, gvp)?.id === 262000, 'Bromo -> Tengger Caldera, Anak Krakatau -> Krakatau');
  ok(matchMagma({ name: 'Seulawah Agam', province: 'Aceh' }, gvp) === null, 'unknown volcano: no match');
  const r = magmaElevated([{ name: 'Lewotobi Laki-laki', province: 'Nusa Tenggara Timur', level: 3, word: 'Siaga' }, { name: 'Lewotobi Perempuan', province: 'Nusa Tenggara Timur', level: 2, word: 'Waspada' },
    { name: 'Merapi', province: 'Jawa Tengah', level: 1, word: 'Normal' }, { name: 'Seulawah Agam', province: 'Aceh', level: 2, word: 'Waspada' }], gvp);
  ok(r.list.length === 1 && r.list[0].name === 'Lewotobi Laki-laki' && r.list[0].color === 'ORANGE', `two peaks, one volcano: the higher level kept (${r.list.map(x => `${x.name} ${x.levelLocal}`)})`);
  ok(r.unmatched.join() === 'Seulawah Agam', 'Level I left out, unmatched reported');
}

// 3. Japan's tsunami messages
{
  const m = (eid, rdt, ttl, ift, kind, extra = {}) => ({ eid, rdt, ttl, ift, ser: 0, at: '2026-12-15T20:00:00+09:00', anm: '三陸沖', en_anm: 'Off Sanriku', acd: '288', cod: '+39.0+143.5-10000/', mag: '7.1',
    kind: [{ code: '100', kind }], en_ttl: 'Tsunami Information', ...extra });
  const list = [
    m('A', '2026-12-15T20:03:00+09:00', '津波警報・注意報・予報', '発表', '津波注意報'),
    m('A', '2026-12-15T20:30:00+09:00', '津波警報・注意報・予報', '発表', '津波警報'),
    m('B', '2026-12-15T10:00:00+09:00', '津波予報', '発表', '津波予報（若干の海面変動）', { anm: 'アリューシャン列島', en_anm: 'Aleutian Islands' }),
    m('C', '2026-12-15T21:00:00+09:00', '津波警報・注意報・予報', '取消', '津波注意報'),
    m('D', '2026-12-10T10:00:00+09:00', '津波予報', '発表', '津波予報（若干の海面変動）')
  ];
  const t = parseJmaTsunami(list, NOW), by = Object.fromEntries(t.map(x => [x.place + (x.severity === 'cancelled' ? '!' : ''), x]));
  ok(t.length === 3, `3 events in the last 24 h (one per event): ${t.map(x => `${x.place}: ${x.severity}`).join('; ')}`);
  ok(t.find(x => x.severity === 'warning')?.title === 'Tsunami warning', 'event A: its latest message (a warning) counts');
  ok(t.find(x => x.place === 'Aleutian Islands')?.severity === 'forecast', 'a forecast of slight sea-level change is only a forecast');
  ok(t.some(x => x.severity === 'cancelled'), 'cancelled messages say so');
  const w = t.find(x => x.severity === 'warning');
  ok(w.lat === 39 && w.lon === 143.5 && w.mag === 7.1 && w.time === Date.parse('2026-12-15T11:30:00Z'), `place and time read: ${w.lat},${w.lon} M${w.mag} ${new Date(w.time).toISOString()}`);
}

// 4. Indonesia's call on each M5+ quake (BMKG)
{
  const g = (dt, mag, potensi) => ({ Tanggal: '', Jam: '', DateTime: dt, Coordinates: '3.00,126.81', Magnitude: mag, Kedalaman: '10 km', Wilayah: '111 km Tenggara MELONGUANE-SULUT', Potensi: potensi });
  const b = parseBmkg({ Infogempa: { gempa: [g('2026-12-15T11:20:37+00:00', '5.4', 'Tidak berpotensi tsunami'), g('2026-12-15T09:00:00+00:00', '7.2', 'Berpotensi tsunami'),
    g('2026-12-15T08:00:00+00:00', '5.0', 'Gempa ini dirasakan untuk diteruskan pada masyarakat'), g('2026-12-12T11:20:37+00:00', '5.5', 'Tidak berpotensi tsunami')] } }, NOW);
  ok(b.length === 2 && b[0].severity === 'none' && b[1].severity === 'possible', `last 24 h, with a tsunami call: ${b.map(x => `M${x.mag} ${x.severity}`).join(', ')}`);
  ok(b[0].lat === 3 && b[0].lon === 126.81 && b[0].depth === 10, 'coordinates and depth read');
  const one = parseBmkg(JSON.parse('{"Infogempa":{"gempa":{"DateTime":"2026-12-15T11:51:58+00:00","Coordinates":"-0.95,120.34","Magnitude":"5.1","Kedalaman":"5 km","Wilayah":"x","Potensi":"Tidak berpotensi tsunami"}}}'), NOW);
  ok(one.length === 1, 'a single quake (not a list) is read too');
}

// 5. NOAA bulletins (the Worker's parser, on real feeds)
{
  const src = fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8').replace('export default {', 'const __default = {') + '\n;({ parseNoaaAtom });';
  const W = vm.runInThisContext(src);
  const p = W.parseNoaaAtom(fx('noaa-pheb.xml'), 'PTWC'), a = W.parseNoaaAtom(fx('noaa-paaq.xml'), 'NTWC');
  ok(p.length === 1 && p[0].region === 'CHIAPAS MEXICO' && p[0].category === 'Information' && p[0].mag === 6.8 && p[0].lat === 16.367, `PTWC: ${p[0]?.title} / ${p[0]?.region} M${p[0]?.mag}`);
  ok(a[0]?.note === 'An earthquake has occurred; a tsunami is not expected.' && a[0].url.startsWith('https://www.tsunami.gov/events/PAAQ/'), `NTWC note and bulletin link: ${a[0]?.note}`);
  const warn = fx('noaa-paaq.xml').replace('<strong>Category:</strong> Information', '<strong>Category:</strong> Warning');
  ok(W.parseNoaaAtom(warn, 'NTWC')[0].category === 'Warning', 'a warning bulletin is read as one');
  ok(noaaSeverity('Warning') === 'warning' && noaaSeverity('Threat') === 'warning' && noaaSeverity('Advisory') === 'advisory' && noaaSeverity('Watch') === 'advisory'
    && noaaSeverity('Information') === 'information' && noaaSeverity('Cancellation') === 'cancelled', 'NOAA categories');
}

// 6. How the Tsunamis tab weighs them
{
  const info = { agency: 'NOAA NTWC', severity: 'information', title: 'Info', time: NOW - 3600e3 };
  const adv = { agency: 'JMA', severity: 'advisory', title: 'Tsunami advisory', time: NOW - 600e3 };
  const warn = { agency: 'BMKG', severity: 'possible', title: 'May cause a tsunami', time: NOW - 300e3 };
  ok(summarize({ official: [info], now: NOW }).level === 'none', 'an information statement alone: nothing to report');
  ok(summarize({ official: [info, adv], now: NOW }).level === 'watch', 'an official advisory: worth a look');
  const s = summarize({ official: [info, adv, warn], now: NOW });
  ok(s.level === 'alert' && s.officialWarning && !s.ownAlert && s.official[0] === warn, 'an official warning: alert, said to be official, listed first');
  ok(officialSummary([{ severity: 'cancelled', time: 1 }]).warning === false, 'a cancellation is not a warning');
}

console.log(fails ? `\n${fails} failed` : '\nofficial alerts: all checks passed');
process.exit(fails ? 1 : 0);
