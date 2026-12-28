import { CONFIG } from '../config.js';
import * as MapLayers from './map-layers.js';
import { MapTools } from './map-tools.js';
import { renderDartBuoys } from './dart-layer.js';
import { loadBathy, bathyLoaded } from '../analysis/travel-time.js';
import { qualifies } from '../analysis/tsunami-context.js';
import { renderTsunamiBands } from './tsunami-layer.js';
import { renderVolcanoes } from './volcano-layer.js';
import { renderGauges } from './gauge-layer.js';
import { setWrapCenter, wrapLon, track, rewrapGroups } from './wrap.js';
import { quakeCardHtml } from '../info/quake-card.js';
import { fillForecast } from '../info/aftershock-card.js';
import { heatWeight } from '../analysis/history-codec.js';

export class SeismicMap {
  constructor(elementId) {
    const el = document.getElementById(elementId);
    this.el = el;
    // zoomSnap 0 lets the zoom-out limit land exactly where the whole world fits the map width.
    this.map = L.map(elementId, { zoomSnap: 0, maxBoundsViscosity: 1.0 });
    this.map.setMaxBounds([[-85.05, -3600], [85.05, 3600]]); // no limit sideways (the world wraps), just up/down
    this.updateMinZoom();
    this.map.setView(Array.of(CONFIG.mapDefaults.centerLat, CONFIG.mapDefaults.centerLon), this.map.getMinZoom(), { animate: false });
    setWrapCenter(this.map.getCenter().lng);
    this.markerById = new Map();

    this.layers = {
      quakes: L.layerGroup().addTo(this.map),
      waves: L.layerGroup().addTo(this.map),
      swarms: L.layerGroup().addTo(this.map),
      dart: L.layerGroup().addTo(this.map),
      tsunami: L.layerGroup().addTo(this.map),
      volcanoes: L.layerGroup().addTo(this.map),    // erupting and elevated volcanoes
      volcanoesAll: L.layerGroup(),                 // every Holocene volcano, off by default
      gauges: L.layerGroup(),                       // coastal sea-level gauges, off by default
      faults: L.layerGroup().addTo(this.map),
      magnetometers: L.layerGroup(), // hidden by default; enabled from the Magnetics chip
      terminator: L.layerGroup().addTo(this.map),
      home: L.layerGroup().addTo(this.map),
      heat: L.layerGroup() // quake density heatmap, off by default
    };

    this.map.createPane('subsolar').style.zIndex = 330;   // the big Subsolar Point circle sits underneath everything so it never blocks a click
    // volcano triangles sit just under the quake dots, so a dot on top of a volcano stays clickable
    this.map.createPane('volcanoes').style.zIndex = 395;
    this.map.createPane('gauges').style.zIndex = 385;     // tide-gauge dots: above the day/night shading, below volcanoes and quakes

    this.tools = new MapTools(this.map, document.querySelector('.map-wrapper'));
    this.tools.setScale(true); // the scale bar is always shown

    // Quake card button: draw/clear distance rings around that quake
    this.map.on('popupopen', (e) => {
      // the official aftershock forecast, read from USGS when the card opens
      const oaf = e.popup.getElement()?.querySelector('.quake-card-oaf');
      if (oaf) fillForecast(oaf, oaf.dataset.id, () => { if (e.popup.isOpen()) e.popup.update(); });
      const btn = e.popup.getElement()?.querySelector('.quake-card-rings');
      if (!btn) return;
      const lat = parseFloat(btn.dataset.lat);
      const lon = parseFloat(btn.dataset.lon);
      const sync = () => { btn.textContent = this.tools.hasRings(lat, lon) ? '◎ Hide distance rings' : '◎ Show distance rings'; };
      sync();
      btn.addEventListener('click', () => { this.tools.toggleRings(lat, lon, wrapLon(lon)); sync(); });
    });

    this.heatLayer = null;
    this.heatQuakes = new Array();   // the live quakes drawn now (the magnitude pill's choice)
    this.liveQuakes = new Array();   // every live quake, whatever the pill says: what the Research views add to the record
    if (typeof L.heatLayer === 'function') {
      this.heatLayer = L.heatLayer(new Array(), {
        radius: 24, blur: 28, maxZoom: 3, minOpacity: 0.35,
        gradient: { 0.2: '#2c7bb6', 0.4: '#abd9e9', 0.6: '#ffffbf', 0.8: '#fdae61', 1.0: '#d7191c' }
      });
      // leaflet.heat appends its canvas on top of the quake dots; tuck it underneath and let clicks pass through.
      this.heatLayer.on('add', () => {
        const c = this.heatLayer._canvas;
        if (c) { c.style.zIndex = -1; c.style.pointerEvents = 'none'; }
        this.refreshHeat(); // catch up with data that arrived while the heatmap was off
      });
      this.layers.heat.addLayer(this.heatLayer);
    }

    const h1 = "server.arcgisonline";
    const h2 = "com";
    L.tileLayer(`https://${h1}.${h2}/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
      attribution: '&copy; Esri & OpenStreetMap',
      maxZoom: 16
    }).addTo(this.map);

    // Keep the zoom-out limit matched to the map's size (window resize, fullscreen, layout changes).
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => { this.map.invalidateSize({ animate: false }); this.updateMinZoom(); }).observe(el);
    }

    // As the view moves, anything that now belongs on the other side of the view hops across (one copy each).
    let queued = false;
    this.map.on('move', () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; this.rewrap(); });
    });

    this.updateSolarTerminator();
    if (new URLSearchParams(location.search).has('debug')) window.__seismicMap = this;
  }

  // The most you can zoom out is "the whole world fits the map width": the view is then never wider
  // than 360 degrees, so nothing is ever visible twice.
  updateMinZoom() {
    const size = this.map.getSize();
    if (!size.x || !size.y) return;
    const z = Math.log2(Math.max(size.x, size.y) / 256);
    this.map.setMinZoom(z);
    if (this.map.getZoom() < z) this.map.setZoom(z, { animate: false });
  }

  rewrap() {
    setWrapCenter(this.map.getCenter().lng);
    const groups = [this.layers.quakes, this.layers.waves, this.layers.swarms, this.layers.dart,
      this.layers.volcanoes, this.layers.volcanoesAll, this.layers.gauges, this.layers.magnetometers, this.layers.terminator, this.layers.home];
    if (rewrapGroups(groups) > 0) this.refreshHeat();
  }

  refreshHeat() {
    // leaflet.heat throws if it is updated while removed from the map (after being toggled off), so only update when shown.
    if (!this.heatLayer || !this.heatLayer._map) return;
    // Bigger quakes weigh more, so an M5 cluster glows brighter than an M1 cluster (the Historical heat map uses the same weight).
    this.heatLayer.setLatLngs(this.heatQuakes.map(q => [q.lat, wrapLon(q.lon), heatWeight(q.mag)]));
  }

  setLayerVisibility(key, visible) {
    const layer = this.layers[key];
    if (!layer) return;
    if (visible && !this.map.hasLayer(layer)) this.map.addLayer(layer);
    else if (!visible && this.map.hasLayer(layer)) this.map.removeLayer(layer);
  }

  addFaultLines(geoJson) { MapLayers.renderFaultLines(this.layers.faults, geoJson); }
  updateDartBuoys(buoys, quakes) { this._buoys = [buoys, quakes]; renderDartBuoys(this.layers.dart, buoys, quakes); this.loadRoutes(); }
  updateTsunamiBands(quakes) { this._bands = quakes; renderTsunamiBands(this.layers.tsunami, quakes); this.loadRoutes(); }
  // The ocean-depth data (about 120 KB) is only fetched once a large shallow quake needs it; then both layers redraw with sea routes.
  loadRoutes() {
    const quakes = this._bands || [];
    if (bathyLoaded() || this._routesTried || !quakes.some(q => qualifies(q, Date.now()))) return;
    this._routesTried = true;
    loadBathy().then(() => {
      renderTsunamiBands(this.layers.tsunami, this._bands || []);
      if (this._buoys) renderDartBuoys(this.layers.dart, ...this._buoys);
    }).catch(() => { /* keep the circle-based estimate */ });
  }
  updateGauges(data) { renderGauges(this.layers.gauges, data); }
  updateVolcanoes(data) { this.volcanoData = data; renderVolcanoes(this.layers.volcanoes, this.layers.volcanoesAll, data); }   // kept for Volcano unrest's cards
  updateClusters(sequences, hotZones) { MapLayers.renderClusters(this.layers.swarms, sequences, hotZones); }
  // US stations (live, USGS) and worldwide stations (INTERMAGNET, a little behind) arrive separately; draw both, USGS winning for a shared code.
  updateMagnetometers(stations) { this.magUsgs = stations; this.drawMagnetometers(); }
  updateWorldMagnetometers(stations) { this.magWorld = stations; this.drawMagnetometers(); }
  drawMagnetometers() {
    const usgs = this.magUsgs || [], codes = new Set(usgs.map(s => s.code));
    MapLayers.renderMagnetometers(this.layers.magnetometers, usgs.concat((this.magWorld || []).filter(s => !codes.has(s.code))));
  }
  updateSolarTerminator() { MapLayers.renderSolarTerminator(this.layers.terminator); }
  updateQuakes(quakes, all) {
    this.heatQuakes = quakes;
    this.liveQuakes = all;
    this.refreshHeat();
    MapLayers.renderQuakes(this.layers.quakes, this.layers.waves, this.markerById, quakes);
  }

  // The saved "home" location: a pin on the map (null removes it).
  showHome(home) {
    this.layers.home.clearLayers();
    if (!home) return;
    const pin = track(L.marker([home.lat, wrapLon(home.lon)], {
      keyboard: false,
      icon: L.divIcon({ className: 'home-pin', html: '📍', iconSize: [24, 24], iconAnchor: [12, 22] })
    }), home.lon);
    pin.bindTooltip(`Home: ${home.name}`, { direction: 'top', offset: [0, -20] });
    pin.addTo(this.layers.home);
  }

  goHome(home, animate = true) {
    const zoom = Math.max(this.map.getMinZoom(), home.zoom || 6);
    const target = [home.lat, wrapLon(home.lon)];
    if (animate) this.map.flyTo(target, zoom, { duration: 1.4 });
    else this.map.setView(target, zoom, { animate: false });
  }

  focusQuake(eq) {
    // Fly to wherever the quake is currently drawn (always the nearest copy, so the shortest way round).
    const marker = this.markerById.get(eq.id);
    const target = marker ? marker.getLatLng() : L.latLng(eq.lat, wrapLon(eq.lon));
    this.map.flyTo(target, Math.max(6, this.map.getZoom()), { duration: 1.2 });
    // Look the marker up after the flight: the list may have redrawn its markers meanwhile. If its dot is hidden by the
    // magnitude filter (for example in "< M1" view), open the same card on its own at the quake.
    this.map.once('moveend', () => {
      const m = this.markerById.get(eq.id);
      if (m) { m.openPopup(); return; }
      L.popup({ maxWidth: 320, minWidth: 280, className: 'quake-popup', autoPanPaddingTopLeft: [50, 75], autoPanPaddingBottomRight: [20, 60] })
        .setLatLng(L.latLng(eq.lat, wrapLon(eq.lon))).setContent(quakeCardHtml(eq)).openOn(this.map);
    });
  }

  focusLocation(lat, lon, zoom = 7) {
    this.map.flyTo(Array.of(lat, wrapLon(lon)), zoom, { duration: 1.2 });
  }
}
