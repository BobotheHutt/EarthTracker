import { wrapLon, track } from './wrap.js';
import { distanceKm } from '../worker/regions.js';
import { loadBuoy, loadBuoySummaries, loadBuoyLive } from '../feeds/dart-data.js';
import { tsunamiCauses, qualifies } from '../analysis/tsunami-context.js';
import { buoyCardHtml, buoyStatus } from '../info/buoy-card.js';

// Remembered between redraws (the map redraws every minute): id -> { analysis } | { error: true }
const states = new Map();
const COLORS = { ok: '#22c55e', watch: '#eab308', alert: '#ef4444', unknown: '#64748b' };

// The buoy card is tall and grows after its data arrives. Leaflet's own auto-pan only runs once, so after each content
// change we check whether the top has slid under the map's top edge (and controls) and nudge the view down if so.
function ensureVisible(marker) {
  const map = marker._map, el = marker.getPopup()?.getElement();
  if (!map || !el) return;
  const pt = map.latLngToContainerPoint(marker.getLatLng());
  const deficit = 64 - (pt.y - el.offsetHeight - 30);
  if (deficit > 0) map.panBy([0, -deficit]);
}

function styleFor(level, nearBig, expecting) {
  const hot = level === 'alert' || nearBig;
  return {
    radius: hot ? 9 : 5,
    // pink outline while the estimated tsunami front is at (or just past) this buoy
    color: expecting ? '#ec4899' : hot ? COLORS.alert : COLORS[level] || COLORS.ok,
    fillColor: hot ? COLORS.alert : COLORS[level] || COLORS.ok,
    fillOpacity: 0.75,
    weight: expecting ? 3 : 1.5
  };
}

// Buoys that are in "watch" (with a big quake that could explain it) or "alert" right now, for the Tsunamis tab.
export function buoyAlerts(buoys, quakes) {
  const out = [];
  for (const b of buoys) {
    const state = states.get(b.id);
    if (!state?.analysis) continue;
    const causes = tsunamiCauses(b, quakes, state.analysis.endT * 1000), level = buoyStatus(state.analysis, causes).level;
    if (level === 'alert' || (level === 'watch' && causes.length)) out.push({ id: b.id, name: b.name, lat: b.lat, lon: b.lon, level, causes, t: state.analysis.latest?.t ? state.analysis.latest.t * 1000 : null });
  }
  return out;
}

export function renderDartBuoys(layer, buoys, quakes) {
  // Keep a buoy popup open across the redraw
  let openId = null;
  layer.eachLayer(m => { if (m._buoyId && m.isPopupOpen()) openId = m._buoyId; });
  layer.clearLayers();

  const bigNow = quakes.filter(q => q.mag >= 6.5 && q.ageSec < 7200);
  const markers = new Map();

  const causesFor = (b, state) => tsunamiCauses(b, quakes, state?.analysis ? state.analysis.endT * 1000 : Date.now());
  // Pink outline only while the estimated front is at this buoy (inside the band, or passed within the last 2 hours)
  const isExpecting = (b) => { const now = Date.now(); return tsunamiCauses(b, quakes, now).some(c => now >= c.earliest && now <= c.latest + 2 * 3600000); };
  // Grey until we have actually looked at the buoy. Yellow only when a large quake could explain an unusual reading;
  // without one it is almost always weather or noise, so the dot stays green (the card still says what we saw).
  const levelFor = (b, state) => {
    if (!state?.analysis) return 'unknown';
    const causes = causesFor(b, state), level = buoyStatus(state.analysis, causes).level;
    return level === 'watch' && !causes.length ? 'ok' : level;
  };

  function refresh(b) {
    const marker = markers.get(b.id); if (!marker) return;
    const state = states.get(b.id);
    const nearBig = bigNow.some(q => distanceKm(q.lat, q.lon, b.lat, b.lon) <= 3000);
    const style = styleFor(levelFor(b, state), nearBig, isExpecting(b));
    marker.setStyle(style);
    marker.setRadius(style.radius);
    if (marker.isPopupOpen()) {
      marker.getPopup().setContent(buoyCardHtml(b, state || { loading: true }, causesFor(b, state)));
      ensureVisible(marker);
    }
  }

  function check(b) {
    return loadBuoy(b.id)
      .then(res => states.set(b.id, { analysis: res.analysis }))
      .catch(() => states.set(b.id, { error: true }))
      .then(() => refresh(b));
  }

  buoys.forEach(b => {
    const state = states.get(b.id);
    const nearBig = bigNow.some(q => distanceKm(q.lat, q.lon, b.lat, b.lon) <= 3000);
    const marker = track(L.circleMarker(Array.of(b.lat, wrapLon(b.lon)), styleFor(levelFor(b, state), nearBig, isExpecting(b))), b.lon);
    marker._buoyId = b.id;
    marker.bindPopup(() => buoyCardHtml(b, states.get(b.id) || { loading: true }, causesFor(b, states.get(b.id))),
      { maxWidth: 340, minWidth: 300, maxHeight: 520, className: 'quake-popup buoy-popup', autoPanPaddingTopLeft: [50, 75], autoPanPaddingBottomRight: [20, 60] });
    marker.on('popupopen', () => {
      // The buoy card is tall; at world zoom a buoy near the top of the map has no room for it, so come in a little
      const map = marker._map;
      if (map && map.getZoom() < 3) {
        // come in to zoom 3 with the buoy in the lower part of the map, leaving room for the card above it
        const centre = map.unproject(map.project(marker.getLatLng(), 3).subtract([0, 0.3 * map.getSize().y]), 3);
        map.setView(centre, 3, { animate: true });
      }
      const cur = states.get(b.id);
      if (!cur?.analysis) states.set(b.id, { loading: true });
      marker.getPopup().setContent(buoyCardHtml(b, states.get(b.id), causesFor(b, states.get(b.id))));
      // Summaries from the published file have no fast-recording waveform; fetch the full file for that (or if nothing is known yet)
      if (!cur?.analysis || (cur.analysis.event && !cur.analysis.event.series)) check(b);
    });
    marker.addTo(layer);
    markers.set(b.id, marker);
  });

  // Every dot gets its status from the file our GitHub Action publishes (all buoys in one small request). If that is
  // missing or stale, fall back to loading buoys one at a time through the relay: buoys a big shallow quake could have
  // reached first (nearest first), then the rest, a few at a time.
  const checkOneByOne = () => {
    const queue = buoys
      .filter(b => !states.get(b.id)?.analysis && !states.get(b.id)?.error)
      .map(b => ({ b, causes: tsunamiCauses(b, quakes, Date.now()) }))
      .sort((x, y) => (y.causes.length > 0) - (x.causes.length > 0) || (x.causes[0]?.km ?? 0) - (y.causes[0]?.km ?? 0));
    let next = 0;
    const worker = async () => { while (next < queue.length) { await check(queue[next++].b); await new Promise(r => setTimeout(r, 250)); } };
    Promise.all([worker(), worker(), worker()]);
  };
  loadBuoySummaries().then(sum => {
    if (!sum) { checkOneByOne(); return; }
    buoys.forEach(b => {
      const a = sum.buoys[b.id];
      if (a === undefined) return;                                   // the Action could not fetch it: leave to the fallback
      const cur = states.get(b.id);
      if (a && !(cur?.analysis?.event?.series && cur.analysis.endT >= a.endT)) states.set(b.id, { analysis: a }); // keep a fuller, not older, copy
      else if (!a && !cur?.analysis) states.set(b.id, { error: true });
      refresh(b);
    });
    if (buoys.some(b => sum.buoys[b.id] === undefined)) checkOneByOne();
  });

  // While a large shallow quake could be reaching buoys, overlay the Worker's minute-by-minute checks for those buoys
  if (quakes.some(q => qualifies(q, Date.now()))) {
    loadBuoyLive().then(liveData => {
      if (!liveData) return;
      for (const b of buoys) {
        const a = liveData.buoys[b.id]; if (!a) continue;
        const cur = states.get(b.id)?.analysis;
        if (cur && cur.endT > a.endT) continue;                     // we already have a newer reading
        if (cur?.event?.series && a.event) a.event.series = cur.event.series; // keep the fast-recording chart we already fetched
        states.set(b.id, { analysis: a }); refresh(b);
      }
    });
  }

  buoys.forEach(refresh);
  if (openId && markers.has(openId)) markers.get(openId).openPopup();
}
