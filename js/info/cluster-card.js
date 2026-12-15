// Cards for sequences (swarms, aftershocks, sizes rising) and hot zones: shown when an outline on the map is clicked,
// and the same words are used in the feed. Sequences come from js/analysis/sequences.js, hot zones from hot-zones.js.
import { escapeHtml, timeAgo } from '../util.js';

export const SEQ_TYPES = {
  swarm: { name: 'Swarm', color: '#ec4899', about: 'No single quake stands out: activity without a clear main event, typical of volcanic, geothermal and fluid-driven places.' },
  aftershocks: { name: 'Aftershocks', color: '#2dd4bf', about: 'One quake clearly bigger than the rest, and the quakes that followed it.' },
  growing: { name: 'Sizes rising', color: '#f43f5e', about: 'The newest quakes are bigger than everything before them. This is not a prediction: most sequences like this die down.' }
};
export const HOT_COLOR = '#a855f7';

const m = (x) => `M${x.toFixed(1)}`;
const belowM1 = (n) => n ? ` (${n} of them below M1, shown on the map only with 'Below M1 only')` : '';
const windowName = (w) => (w === '3h' ? 'the last 3 hours' : 'the last 24 hours');
// a tail probability (hot-zones.js), in words
export function chanceText(log10p) {
  if (log10p < -9) return 'less than 1 in a billion';
  const n = 10 ** -log10p;
  return `about 1 in ${n >= 1e6 ? `${Math.round(n / 1e6).toLocaleString('en-US')} million` : Math.round(n).toLocaleString('en-US')}`;
}
// whose count found a hot zone, in words
const CATALOGUE_NAMES = { USGS: 'USGS', EMSC: 'EMSC (Europe and worldwide)', JMA: "Japan's JMA", INGV: "Italy's INGV", GeoNet: "New Zealand's GeoNet",
  'RéNaSS': "France's RéNaSS", SED: 'the Swiss Seismological Service', KNMI: "the Netherlands' KNMI", NRCan: 'Natural Resources Canada',
  NOA: "Greece's NOA", IMO: 'the Icelandic Met Office', SSN: "Mexico's SSN", NCS: "India's National Center for Seismology", CWA: "Taiwan's Central Weather Administration", BGS: 'the British Geological Survey' };
export const catalogueName = (s) => CATALOGUE_NAMES[s] || s;
export const normalText = (expected) => (expected < 0.05 ? 'almost none' : `about ${expected < 1 ? expected.toFixed(1) : Math.round(expected)}`);

export function sequenceCardHtml(s) {
  const t = SEQ_TYPES[s.type] || SEQ_TYPES.swarm;
  const main = s.type === 'aftershocks'
    ? `<div>After the <b>${m(s.main.mag)}</b> ${timeAgo(s.main.time)}${s.main.inWindow ? '' : ' (earlier than the last 24 hours)'}${s.foreShare >= 0.2 ? `. ${Math.round(100 * s.foreShare)}% of the sequence came before it.` : ''}</div>`
    : '';
  return `<div class="quake-card">
    <div class="quake-card-title" style="color:${t.color}">${t.name}${s.active ? ' · active now' : ''}</div>
    <div><b>${s.n}</b> related quakes in the last 24 hours${belowM1(s.nBelowM1)}</div>
    <div>Biggest: <b>${m(s.maxMag)}</b> · ${s.recent3h} in the last 3 hours · started ${timeAgo(s.start)}</div>
    ${main}
    <div style="opacity:.8; margin-top:.3rem">${t.about}</div>
    <div style="opacity:.8">${escapeHtml(s.place)}</div>
  </div>`;
}

export function hotZoneCardHtml(z) {
  return `<div class="quake-card">
    <div class="quake-card-title" style="color:${HOT_COLOR}">🔥 Hot zone: busier than normal</div>
    <div><b>${z.k}</b> quakes of ${m(z.mc)} and up in ${windowName(z.window)}, where ${normalText(z.expected)} would be normal here.</div>
    <div>Chance of that many at the normal rate: ${chanceText(z.log10p)}.</div>
    <div>Biggest: <b>${m(z.maxMag)}</b>${z.nBelowM1 ? ` · ${z.nBelowM1} below M1` : ''}</div>
    <div style="opacity:.8; margin-top:.3rem">${z.source ? `Counted from ${escapeHtml(catalogueName(z.source))}'s list, against its own past: q` : 'Q'}uakes of ${m(z.mc)} and up, the smallest size ${z.source ? 'it' : 'the network'} reliably records here. "Normal" is this place's own average over the past year.</div>
    <div style="opacity:.8">${escapeHtml(z.place)}</div>
  </div>`;
}
