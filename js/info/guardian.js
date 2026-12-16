// NASA JPL's GUARDIAN reads GNSS (GPS and similar) signals: a large tsunami can ripple the ionosphere above it, and NASA's own "Scout"
// detector flags satellite links that show it. Off unless the user turns it on in the Tsunami layers.
// For each big quake in play, the GitHub gauge job copies GUARDIAN's small result file (which links Scout flagged, and how confident
// it is) into gauges.json; we show that and link to NASA's map. We don't process any GNSS data ourselves. It is NASA's experimental
// research product, not a warning.

let on = false, data = {};
export const setGuardianLinks = (v) => { on = !!v; };
export const guardianLinksOn = () => on;
export const setGuardianData = (g) => { data = g || {}; };

const bigAndRecent = (q) => q && q.mag >= 6.5 && q.depth <= 100 && Date.now() - q.time < 7 * 86400000;

export function guardianLinkHtml(quake) {
  if (!on || !bigAndRecent(quake)) return '';
  return `<a class="quake-card-link" href="https://guardian.jpl.nasa.gov/" target="_blank" rel="noopener noreferrer">NASA GUARDIAN ionosphere view (experimental) ↗</a>`;
}

// Plain-text result for one quake, or null if the toggle is off or there is nothing to say.
export function guardianStatus(quake) {
  if (!on || !bigAndRecent(quake)) return null;
  const g = data[quake.id];
  if (!g) return Date.now() - quake.time < 36 * 3600000 ? 'NASA GUARDIAN: no result received yet.' : null;
  if (g.na) return "NASA GUARDIAN hasn't posted an analysis of this quake (yet).";
  if (!g.st) return 'NASA GUARDIAN: no GNSS stations near this quake have active links.';
  if (!g.fl) return `NASA GUARDIAN checked ${g.st} stations (${g.links} satellite links) near this quake: none flagged so far.`;
  const top = (g.top || []).map(t => `${t[0]}${t[2] !== null && t[2] !== undefined ? ` (${t[2]})` : ''}`).join(', ');
  return `NASA GUARDIAN Scout flagged ${g.fl} of ${g.links} satellite links at ${g.top?.length ? `${g.top.length}+` : 'some'} of ${g.st} nearby stations as a possible tsunami ripple in the ionosphere${g.mx !== null && g.mx !== undefined ? `, highest confidence ${g.mx}` : ''}${top ? `. Strongest: ${top}` : ''}. Experimental, and not a confirmation.`;
}
