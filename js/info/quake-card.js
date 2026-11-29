import { escapeHtml, timeAgo } from '../util.js';

// Detail card shown in the map popup when a quake is clicked (map dot or feed row).
export function quakeCardHtml(eq) {
  const utc = new Date(eq.time).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const isUsgs = !(eq.url && eq.url.includes('seismicportal'));
  const na = 'n/a (EMSC)';
  const link = typeof eq.url === 'string' && eq.url.startsWith('https://')
    ? `<a class="quake-card-link" href="${escapeHtml(eq.url)}" target="_blank" rel="noopener noreferrer">${isUsgs ? 'Open full USGS event page' : 'Open EMSC event page'} ↗</a>`
    : '';
  return `
    <div class="quake-card">
      <div class="quake-card-title">M${eq.mag.toFixed(1)} — ${escapeHtml(eq.place)}</div>
      <div class="quake-card-when">${timeAgo(eq.time)} • ${utc}</div>
      <div class="inspector-grid">
        <div class="inspector-cell"><span>Coordinates</span><strong>${eq.lat.toFixed(3)}°, ${eq.lon.toFixed(3)}°</strong></div>
        <div class="inspector-cell"><span>Focal depth</span><strong>${eq.depth.toFixed(1)} km</strong></div>
        <div class="inspector-cell"><span>Felt reports</span><strong>${isUsgs ? `${eq.felt} reports` : na}</strong></div>
        <div class="inspector-cell"><span>Tsunami flag</span><strong>${!isUsgs ? na : eq.tsunami ? 'YES (check NOAA)' : 'None'}</strong></div>
        <div class="inspector-cell"><span>PAGER alert</span><strong>${isUsgs ? escapeHtml(eq.alert.toUpperCase()) : na}</strong></div>
        <div class="inspector-cell"><span>Magnitude scale</span><strong>${escapeHtml(eq.magType.toUpperCase())}</strong></div>
      </div>
      <button type="button" class="quake-card-rings" data-lat="${eq.lat}" data-lon="${eq.lon}">◎ Show distance rings</button>
      ${link}
    </div>`;
}
