import { wrapLon } from './wrap.js';
import { bandRadii, EARLY, LATE } from '../analysis/tsunami-context.js';
import { fieldFor, contour } from '../analysis/travel-time.js';

// Estimated tsunami arrival band around large shallow quakes: two faint pink dashed lines. Once the ocean-depth data has
// loaded they follow sea routes (drawRouteFront); until then (or if it cannot load) they are plain circles for a 630-850 km/h
// wave. It is an estimate either way, so it is drawn faint and labelled as one.
const RAD = Math.PI / 180;

// Points of a great-circle "circle" of radiusKm around (lat, lon). Longitudes are unwrapped so the line is continuous
// across the dateline; a circle that encloses a pole becomes a line spanning a full 360 degrees of longitude.
function circlePoints(latDeg, lonDeg, radiusKm) {
  const d = radiusKm / 6371, phi1 = latDeg * RAD, lam1 = lonDeg * RAD;
  const pts = [];
  let prev = null;
  for (let b = 0; b <= 360; b += 2) {
    const th = b * RAD;
    const phi2 = Math.asin(Math.sin(phi1) * Math.cos(d) + Math.cos(phi1) * Math.sin(d) * Math.cos(th));
    const lam2 = lam1 + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(phi1), Math.cos(d) - Math.sin(phi1) * Math.sin(phi2));
    let lon = lam2 / RAD;
    if (prev !== null) { while (lon - prev > 180) lon -= 360; while (lon - prev < -180) lon += 360; }
    prev = lon;
    pts.push([Math.max(-85, Math.min(85, phi2 / RAD)), lon]);
  }
  return pts;
}

// Front drawn from the sea-route model: where the wave has got to now, as two lines (7% ahead and 12% behind the model time).
// The lines follow the real routes, so they bend around land and slow down over shallow ground, and stop at coasts.
function drawRouteFront(layer, q, field, hours) {
  const shift = wrapLon(q.lon) - q.lon;
  const outer = contour(field, hours / EARLY);
  const inner = contour(field, hours / LATE);
  [[inner, '6,6'], [outer, '2,6']].forEach(([lines, dash]) => {
    if (!lines.length) return;
    [-360, 0, 360].forEach(off => {
      L.polyline(lines.map(l => l.map(([la, lo]) => [la, lo + shift + off])), { color: '#ec4899', weight: 2, opacity: 0.85, dashArray: dash, interactive: false, smoothFactor: 0.5 }).addTo(layer);
    });
  });
  const longest = outer.reduce((best, l) => (l.length > (best?.length || 0) ? l : best), null);
  if (!longest) return;
  const at = longest[Math.floor(longest.length / 3)];
  L.marker([at[0], at[1] + shift], {
    interactive: false, keyboard: false,
    icon: L.divIcon({ className: 'tsunami-label', html: `Tsunami front estimate · M${q.mag.toFixed(1)} · ${hours.toFixed(1)} h`, iconSize: [190, 16], iconAnchor: [95, 8] })
  }).addTo(layer);
}

export function renderTsunamiBands(layer, quakes) {
  layer.clearLayers();
  const now = Date.now();
  quakes.forEach(q => {
    const r = bandRadii(q, now);
    if (!r) return;
    const field = fieldFor(q);
    if (field) { drawRouteFront(layer, q, field, r.hours); return; }
    const lon0 = wrapLon(q.lon);
    [[r.innerKm, '6,6'], [r.outerKm, '2,6']].forEach(([km, dash]) => {
      if (km < 30) return;
      const pts = circlePoints(q.lat, lon0, km);
      // three copies (one world to each side) so the line keeps going as you pan around the wrap-around map
      [-360, 0, 360].forEach(off => {
        L.polyline(pts.map(([la, lo]) => [la, lo + off]), { color: '#ec4899', weight: 2, opacity: 0.85, dashArray: dash, interactive: false }).addTo(layer);
      });
    });
    // label on the outer line
    const outer = circlePoints(q.lat, lon0, Math.max(r.outerKm, 30));
    const at = outer[Math.round(135 / 2)];
    L.marker(at, {
      interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'tsunami-label', html: `Tsunami front estimate · M${q.mag.toFixed(1)} · ${r.hours.toFixed(1)} h`, iconSize: [190, 16], iconAnchor: [95, 8] })
    }).addTo(layer);
  });
}
