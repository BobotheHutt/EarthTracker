// One globe of data, drawn once. Every point is shown at the longitude (shifted by whole 360-degree steps)
// that lands nearest the middle of the current view, so scrolling east or west keeps showing the same
// events continuing around the world, and nothing is ever drawn twice at once.
let centerLng = 0;

export function setWrapCenter(lng) { centerLng = lng; }
export function wrapLon(lon, center = centerLng) { return lon - 360 * Math.round((lon - center) / 360); }

// Remember a layer's real longitude so it can be re-wrapped as the view moves.
export function track(layer, trueLon) { layer._trueLon = trueLon; return layer; }

// Shapes (outlines, polygons, groups of rectangles) are drawn from coordinates around their real longitude; remember it,
// and shift the whole shape by whole turns of the globe so it sits nearest the middle of the view.
export function trackShape(layer, trueLon) {
  layer._shapeLon = trueLon; layer._shift = 0;
  shiftShape(layer, wrapLon(trueLon) - trueLon);
  return layer;
}
function shiftShape(layer, want) {
  const d = want - layer._shift;
  if (Math.abs(d) < 1e-9) return false;
  const move = (ll) => (Array.isArray(ll) ? ll.map(move) : L.latLng(ll.lat, ll.lng + d));
  const one = (l) => {
    if (l.getLatLngs) l.setLatLngs(move(l.getLatLngs()));
    else if (l.getLatLng) l.setLatLng(move(l.getLatLng()));
    else if (l.eachLayer) l.eachLayer(one);
  };
  one(layer);
  layer._shift = want;
  return true;
}

// Move any tracked layer that now belongs on the other side of the view. Returns how many moved.
export function rewrapGroups(groups) {
  let moved = 0;
  groups.forEach(group => group.eachLayer(layer => {
    if (layer._shapeLon !== undefined) { if (shiftShape(layer, wrapLon(layer._shapeLon) - layer._shapeLon)) moved++; return; }
    if (layer._trueLon === undefined) return;
    const cur = layer.getLatLng();
    const want = wrapLon(layer._trueLon);
    if (Math.abs(cur.lng - want) > 1e-9) { layer.setLatLng([cur.lat, want]); moved++; }
  }));
  return moved;
}
