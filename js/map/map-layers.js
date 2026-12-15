import { escapeHtml, magColor } from '../util.js';
import { quakeCardHtml } from '../info/quake-card.js';
import { wrapLon, track } from './wrap.js';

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

export function renderSwarms(layer, swarms, hotZones) {
  layer.clearLayers();
  const draw = (items, style, popup) => items.forEach(item => {
    const ring = track(L.circle(Array.of(item.lat, wrapLon(item.lon)), { ...style.base, radius: style.radius(item) }), item.lon);
    ring.bindPopup(popup(item));
    ring.addTo(layer);
    ring.bringToBack(); // sit beneath the quake dots so they stay clickable inside the ring
  });

  // Swarm (24 h, M4+): pink, sized to the cluster
  draw(swarms, {
    base: { color: '#ec4899', fillColor: '#ec4899', fillOpacity: 0.12, weight: 2, dashArray: '2,6' },
    radius: (s) => Math.min(90, Math.max(30, s.radiusKm + 12)) * 1000
  }, (s) => `<b>Swarm</b><br>${s.count} M4.0+ quakes over ${Math.max(1, Math.round(s.spanHours))} h<br><b>Peak:</b> M${s.maxMag.toFixed(1)}<br>${escapeHtml(s.place)}`);

  // Hot zone (3 h, any magnitude): purple
  draw(hotZones, {
    base: { color: '#a855f7', fillColor: '#a855f7', fillOpacity: 0.25, weight: 2, dashArray: '5,5' },
    radius: () => 35000
  }, (h) => `<b>🔥 Hot zone</b><br>${h.count} quakes in the last 3 h<br><b>Peak:</b> M${h.maxMag.toFixed(1)}<br>${escapeHtml(h.place)}`);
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
      weight: isTiny ? 0.8 : isMicro ? 1 : 1.5
    }), eq.lon);

    marker.bindPopup(() => quakeCardHtml(eq), { maxWidth: 320, minWidth: 280, className: 'quake-popup', autoPanPaddingTopLeft: [50, 75], autoPanPaddingBottomRight: [20, 60] });
    marker.addTo(quakeLayer);
    markerById.set(eq.id, marker);

    if (eq.ageSec < 1200 && eq.mag >= 2.5) {
      track(L.circle(Array.of(eq.lat, wrapLon(eq.lon)), { radius: eq.ageSec * 6000, color: '#38bdf8', weight: 1, fill: false, dashArray: '4,4' }), eq.lon).addTo(waveLayer);
      track(L.circle(Array.of(eq.lat, wrapLon(eq.lon)), { radius: eq.ageSec * 3500, color: '#ef4444', weight: 1.5, fill: false }), eq.lon).addTo(waveLayer);
    }
  });

  if (openId !== null && markerById.has(openId)) markerById.get(openId).openPopup();
}
