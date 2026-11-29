import { escapeHtml } from '../util.js';

export function openEventInspector(eq) {
  const modal = document.getElementById('info-modal');
  const titleEl = document.getElementById('modal-title');
  const summaryEl = document.getElementById('modal-summary');
  const extraEl = document.getElementById('modal-extra');
  const whyBox = document.getElementById('modal-why-box');
  const linkEl = document.getElementById('modal-wiki-link');

  const utcStr = new Date(eq.time).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const minsAgo = Math.round(Math.max(0, Date.now() - eq.time) / 60000);

  const isUsgs = !(eq.url && eq.url.includes('seismicportal'));
  titleEl.textContent = `M${eq.mag.toFixed(1)} Earthquake — ${eq.place}`;
  summaryEl.textContent = `Occurred ${minsAgo} minutes ago (${utcStr}) at a depth of ${eq.depth.toFixed(1)} km.`;
  whyBox.style.display = 'none';

  extraEl.innerHTML = `
    <div class="inspector-grid">
      <div class="inspector-cell"><span>Coordinates</span><strong>${eq.lat.toFixed(3)}°, ${eq.lon.toFixed(3)}°</strong></div>
      <div class="inspector-cell"><span>Focal Depth</span><strong>${eq.depth.toFixed(1)} km</strong></div>
      <div class="inspector-cell"><span>Public Felt Reports</span><strong>${isUsgs ? `${eq.felt} reports` : 'n/a (EMSC)'}</strong></div>
      <div class="inspector-cell"><span>Tsunami Flag</span><strong>${!isUsgs ? 'n/a (EMSC)' : eq.tsunami ? 'YES (Check NOAA)' : 'None'}</strong></div>
      <div class="inspector-cell"><span>PAGER Alert</span><strong>${isUsgs ? escapeHtml(eq.alert.toUpperCase()) : 'n/a (EMSC)'}</strong></div>
      <div class="inspector-cell"><span>Magnitude Scale</span><strong>${escapeHtml(eq.magType.toUpperCase())}</strong></div>
    </div>
  `;

  linkEl.style.display = '';
  linkEl.textContent = eq.url && eq.url.includes('seismicportal') ? 'Open EMSC Event Page ↗' : 'Open Full USGS Event Page ↗';
  linkEl.href = eq.url;
  modal.classList.add('open');
}
