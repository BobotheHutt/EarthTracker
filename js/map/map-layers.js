import { escapeHtml, magColor } from '../util.js';
import { quakeCardHtml } from '../info/quake-card.js';
import { wrapLon, track, trackShape } from './wrap.js';
import { sequenceCardHtml, hotZoneCardHtml, SEQ_TYPES, HOT_COLOR } from '../info/cluster-card.js';

export function renderFaultLines(layer, geoJsonData) {
  if (!geoJsonData) return;
  // Background lines tile like the map itself: one copy per world (-1, 0, +1) so they continue past the edges.
  [-360, 0, 360].forEach(offset => {
    L.geoJSON(geoJsonData, {
      interactive: false,
      coordsToLatLng: (c) => L.latLng(c[1], c[0] + offset),
      style: { color: '#f97316', weight: 1.2, opacity: 0.45 }
    }).addTo(layer);
  });
}

// Sequences (swarms, aftershocks, sizes rising) are drawn as an outline around their quakes; hot zones as the grid squares
// that were tested, with an outline round the outside. Shapes are drawn under the quake dots, which stay clickable.
export function renderClusters(layer, sequences, hotZones) {
  layer.clearLayers();
  const add = (shape, trueLon, html) => { trackShape(shape, trueLon); shape.bindPopup(html); shape.addTo(layer); shape.bringToBack(); };

  (hotZones || []).forEach(z => {
    const html = hotZoneCardHtml(z);
    const fill = L.featureGroup(z.rects.map(r => L.rectangle(r, { stroke: false, fillColor: HOT_COLOR, fillOpacity: 0.16, className: 'live-quake' })));
    const lon0 = z.rects[0][0][1];   // the shape's coordinates are unwrapped around this longitude
    add(fill, lon0, html);
    add(L.polyline(z.edges, { color: HOT_COLOR, weight: 2, opacity: 0.9, dashArray: '5,5', className: 'live-quake' }), lon0, html);
  });

  (sequences || []).forEach(s => {
    const t = SEQ_TYPES[s.type] || SEQ_TYPES.swarm;
    const style = {
      color: t.color, fillColor: t.color, weight: s.type === 'growing' ? 2.5 : 2, opacity: s.active ? 0.95 : 0.55,
      fillOpacity: s.active ? 0.12 : 0.06, dashArray: s.type === 'growing' ? null : s.type === 'aftershocks' ? '2,6' : '6,5',
      className: 'live-quake'
    };
    // a very tight cluster gets a small circle, so it can still be seen and clicked
    const lats = s.outline.map(p => p[0]), lons = s.outline.map(p => p[1]);
    const span = s.outline.length ? Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lons) - Math.min(...lons)) : 0;
    const shape = s.outline.length >= 3 && span > 0.04
      ? L.polygon(s.outline, style)
      : L.circle([s.lat, s.lon - 360 * Math.round((s.lon - (lons[0] ?? s.lon)) / 360)], { ...style, radius: 3000 });
    add(shape, s.outline.length ? s.outline[0][1] : s.lon, sequenceCardHtml(s));
  });
}

// Near the poles the field swings much more in an ordinary night (aurora), so the "spike" line is higher there.
const spikeLimit = (lat) => (Math.abs(lat) >= 55 ? 50 : 15);

export function renderMagnetometers(layer, stations) {
  layer.clearLayers();
  stations.forEach(st => {
    const old = st.world && st.ageMs > 3 * 3600e3;          // worldwide data this old is shown faded
    const spike = !old && Math.abs(st.currentDelta) > spikeLimit(st.lat);
    const marker = track(L.circleMarker(Array.of(st.lat, wrapLon(st.lon)), {
      radius: spike ? 12 : 7,
      color: '#f59e0b',
      fillColor: spike ? '#ef4444' : '#f59e0b',
      fillOpacity: old ? 0.25 : 0.7,
      opacity: old ? 0.5 : 1,
      weight: 2
    }), st.lon);
    // the label shows on hover or tap; only a station in a spike keeps its label showing
    marker.bindTooltip(`${st.code}: ${st.currentDelta.toFixed(1)} nT`, { permanent: spike, direction: 'top', className: 'obs-label' });
    const ago = st.world ? (st.ageMs < 5400e3 ? 'within the last hour' : `${Math.round(st.ageMs / 3600e3)} h ago`) : 'live';
    marker.bindPopup(`<b>${st.world ? 'INTERMAGNET' : 'USGS'} magnetometer (${escapeHtml(st.code)})</b><br>${escapeHtml(st.name)}${st.institute ? `<br><span style="opacity:.75">${escapeHtml(st.institute)}</span>` : ''}<br>H-variation over the last hour: <b>${st.currentDelta.toFixed(2)} nT</b><br><span style="opacity:.75">Newest reading: ${ago}${old ? ' (faded: older than 3 h)' : ''}</span>`);
    marker.addTo(layer);
  });
}

export function renderSolarTerminator(layer) {
  layer.clearLayers();
  const now = new Date();
  const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
  const decRad = -23.44 * Math.cos((2 * Math.PI / 365) * (dayOfYear + 10)) * (Math.PI / 180);
  const subLat = decRad * (180 / Math.PI);
  let subLon = (12 - (now.getUTCHours() + now.getUTCMinutes() / 60)) * 15;
  if (subLon < -180) subLon += 360;
  if (subLon > 180) subLon -= 360;

  const coords = new Array();
  for (let lon = -540; lon <= 540; lon += 5) { // three worlds wide so the shading continues past the edges
    const ha = (lon - subLon) * (Math.PI / 180);
    coords.push(Array.of(Math.atan(-Math.cos(ha) / Math.tan(decRad)) * (180 / Math.PI), lon));
  }
  const pole = decRad >= 0 ? -90 : 90;
  coords.push(Array.of(pole, 540), Array.of(pole, -540));

  L.polygon(coords, { color: 'none', fillColor: '#020617', fillOpacity: 0.38, interactive: false }).addTo(layer);
  track(L.circle(Array.of(subLat, wrapLon(subLon)), { radius: 2500000, color: '#facc15', weight: 1, dashArray: '4,4', fillColor: '#facc15', fillOpacity: 0.08, pane: 'subsolar' }), subLon)
    .addTo(layer).bindPopup('<b>Subsolar Point</b><br>Peak Dayside Ionospheric Heating');
}

export function renderQuakes(quakeLayer, waveLayer, markerById, quakes) {
  // Remember which popup is open so refreshes (every 60s and every live push) don't close it.
  let openId = null;
  markerById.forEach((m, id) => { if (m.isPopupOpen()) openId = id; });
  quakeLayer.clearLayers();
  waveLayer.clearLayers();
  markerById.clear();

  // Draw weakest first so the biggest quakes always end up on top.
  Array.from(quakes).sort((a, b) => a.mag - b.mag).forEach(eq => {
    const isMicro = eq.mag < 2.5, isTiny = eq.mag < 1;   // below M1: the smallest, faintest dots
    const color = magColor(eq.mag);
    const marker = track(L.circleMarker(Array.of(eq.lat, wrapLon(eq.lon)), {
      radius: isTiny ? 2.5 : isMicro ? 3.5 : Math.max(5, eq.mag * 2.5),
      color,
      fillColor: color,
      fillOpacity: isTiny ? 0.35 : isMicro ? 0.45 : 0.6,
      weight: isTiny ? 0.8 : isMicro ? 1 : 1.5,
      className: 'live-quake'   // hidden while the Historical view is on (css/map-controls.css)
    }), eq.lon);

    marker.bindPopup(() => quakeCardHtml(eq), { maxWidth: 320, minWidth: 280, className: 'quake-popup', autoPanPaddingTopLeft: [50, 75], autoPanPaddingBottomRight: [20, 60] });
    marker.addTo(quakeLayer);
    markerById.set(eq.id, marker);

    if (eq.ageSec < 1200 && eq.mag >= 2.5) {
      track(L.circle(Array.of(eq.lat, wrapLon(eq.lon)), { radius: eq.ageSec * 6000, color: '#38bdf8', weight: 1, fill: false, dashArray: '4,4', className: 'live-quake' }), eq.lon).addTo(waveLayer);
      track(L.circle(Array.of(eq.lat, wrapLon(eq.lon)), { radius: eq.ageSec * 3500, color: '#ef4444', weight: 1.5, fill: false, className: 'live-quake' }), eq.lon).addTo(waveLayer);
    }
  });

  if (openId !== null && markerById.has(openId)) markerById.get(openId).openPopup();
}
