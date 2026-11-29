// One globe of data, drawn once. Every point is shown at the longitude (shifted by whole 360-degree steps)
// that lands nearest the middle of the current view, so scrolling east or west keeps showing the same
// events continuing around the world, and nothing is ever drawn twice at once.
let centerLng = 0;

export function setWrapCenter(lng) { centerLng = lng; }
export function wrapLon(lon, center = centerLng) { return lon - 360 * Math.round((lon - center) / 360); }

// Remember a layer's real longitude so it can be re-wrapped as the view moves.
export function track(layer, trueLon) { layer._trueLon = trueLon; return layer; }

// Move any tracked layer that now belongs on the other side of the view. Returns how many moved.
export function rewrapGroups(groups) {
  let moved = 0;
  groups.forEach(group => group.eachLayer(layer => {
    if (layer._trueLon === undefined) return;
    const cur = layer.getLatLng();
    const want = wrapLon(layer._trueLon);
    if (Math.abs(cur.lng - want) > 1e-9) { layer.setLatLng([cur.lat, want]); moved++; }
  }));
  return moved;
}
