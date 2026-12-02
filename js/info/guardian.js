// Optional link to NASA JPL's GUARDIAN ionosphere map, shown on big-quake cards. Off unless the user turns it on in the Tsunami chip.
// GUARDIAN reads GNSS (GPS and similar) signals: a large tsunami can ripple the ionosphere above it, and NASA's map shows that.
// It is NASA's experimental research view, not a warning, and we only link to it (we don't read or process its data).

let on = false;
export const setGuardianLinks = (v) => { on = !!v; };
export const guardianLinksOn = () => on;

export function guardianLinkHtml(quake) {
  if (!on || !quake || !(quake.mag >= 6.5 && quake.depth <= 100 && Date.now() - quake.time < 7 * 86400000)) return '';
  return `<a class="quake-card-link" href="https://guardian.jpl.nasa.gov/" target="_blank" rel="noopener noreferrer">NASA GUARDIAN ionosphere view (experimental) ↗</a>`;
}
