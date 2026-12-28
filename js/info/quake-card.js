import { escapeHtml, timeAgo, magColor, depthText } from '../util.js';
import { getHome } from '../ui/location.js';
import { distanceKm } from '../worker/regions.js';
import { guardianLinkHtml, guardianStatus } from './guardian.js';
import { waveBands } from '../analysis/tsunami-amplitude.js';
import { qualifies } from '../analysis/tsunami-context.js';
import { forecastSlot } from './aftershock-card.js';

const cm = (v) => (v >= 100 ? `${(v / 100).toFixed(1)} m` : `${Math.round(v)} cm`);
function waveLine(eq) {
  if (!qualifies(eq, Date.now())) return '';
  const b = waveBands(eq.mag), r = (x) => `${cm(x.lo)} to ${cm(x.hi)}`;
  return `<div class="quake-card-home">🌊 Possible tsunami waves at coastal gauges (rough, experimental): within 1,000 km ${r(b.near)}, 1,000 to 4,000 km ${r(b.mid)}, farther ${r(b.far)}. Not a warning.</div>`;
}

// Agencies fill in a standard number, most often exactly 10 km, when the data can't settle the depth (USGS marks these
// "operator assigned"; close to half of its M4+ quakes are at exactly 10).
const depthCell = (d) => (d === 10 ? "<strong>10 km</strong><span>(often a stand-in when the depth isn't known)</span>" : `<strong>${depthText(d)}</strong>`);

// Detail card shown in the map popup when a quake is clicked (map dot or feed row).
export function quakeCardHtml(eq) {
  const utc = new Date(eq.time).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  // which catalogue the record came from (live EMSC pushes carry no source field, only their EMSC link)
  const src = eq.source || (eq.url && eq.url.includes('seismicportal') ? 'EMSC' : eq.url && eq.url.includes('geonet.org.nz') ? 'GeoNet' : eq.url && eq.url.includes('ingv.it') ? 'INGV' : 'USGS');
  const isUsgs = src === 'USGS';
  const na = `n/a (${src})`;
  const link = typeof eq.url === 'string' && eq.url.startsWith('https://')
    ? `<a class="quake-card-link" href="${escapeHtml(eq.url)}" target="_blank" rel="noopener noreferrer">${isUsgs ? 'Open full USGS event page' : `Open ${src} ${eq.listPage ? 'earthquake page' : 'event page'}`} ↗</a>`
    : '';
  const home = getHome();
  const fromHome = home
    ? `<div class="quake-card-home">📍 ${Math.round(distanceKm(home.lat, home.lon, eq.lat, eq.lon)).toLocaleString('en-US')} km (${Math.round(distanceKm(home.lat, home.lon, eq.lat, eq.lon) * 0.621371).toLocaleString('en-US')} mi) from ${escapeHtml(home.name)}</div>`
    : '';
  return `
    <div class="quake-card">
      <div class="quake-card-title"><span style="color:${magColor(eq.mag)}">M${eq.mag.toFixed(1)}</span> — ${escapeHtml(eq.place)}</div>
      <div class="quake-card-when">${timeAgo(eq.time)} • ${utc}</div>
      ${fromHome}
      <div class="inspector-grid">
        <div class="inspector-cell"><span>Coordinates</span><strong>${eq.lat.toFixed(3)}°, ${eq.lon.toFixed(3)}°</strong></div>
        <div class="inspector-cell"><span>Focal depth</span>${depthCell(eq.depth)}</div>
        <div class="inspector-cell"><span>Felt reports</span><strong>${isUsgs ? `${eq.felt} reports` : na}</strong></div>
        <div class="inspector-cell"><span>Tsunami flag</span><strong>${!isUsgs ? na : eq.tsunami ? 'YES (check NOAA)' : 'None'}</strong></div>
        <div class="inspector-cell"><span>PAGER alert</span><strong>${isUsgs ? escapeHtml(eq.alert.toUpperCase()) : na}</strong></div>
        <div class="inspector-cell"><span>Magnitude scale</span><strong>${escapeHtml(eq.magType.toUpperCase())}</strong></div>
      </div>
      <button type="button" class="quake-card-rings" data-lat="${eq.lat}" data-lon="${eq.lon}">◎ Show distance rings</button>
      ${waveLine(eq)}
      ${eq.oaf && isUsgs ? forecastSlot(eq.id) : ''}
      ${link}
      ${guardianStatus(eq) ? `<div class="quake-card-home">🛰 ${escapeHtml(guardianStatus(eq))}</div>` : ''}
      ${guardianLinkHtml(eq)}
    </div>`;
}
