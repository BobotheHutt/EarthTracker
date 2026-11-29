import { CONFIG } from '../config.js';
import * as MapLayers from './map-layers.js';

export class SeismicMap {
  constructor(elementId, onInspectQuake) {
    this.map = L.map(elementId).setView(
      Array.of(CONFIG.mapDefaults.centerLat, CONFIG.mapDefaults.centerLon),
      CONFIG.mapDefaults.zoom
    );
    this.onInspectQuake = onInspectQuake;
    this.markerById = new Map();

    this.layers = {
      quakes: L.layerGroup().addTo(this.map),
      waves: L.layerGroup().addTo(this.map),
      swarms: L.layerGroup().addTo(this.map),
      dart: L.layerGroup().addTo(this.map),
      faults: L.layerGroup().addTo(this.map),
      magnetometers: L.layerGroup(), // hidden by default; enabled via Map Layers menu
      terminator: L.layerGroup().addTo(this.map),
      heat: L.layerGroup() // quake density heatmap, off by default
    };

    this.heatLayer = null;
    if (typeof L.heatLayer === 'function') {
      this.heatLayer = L.heatLayer(new Array(), {
        radius: 24, blur: 28, maxZoom: 3, minOpacity: 0.35,
        gradient: { 0.2: '#2c7bb6', 0.4: '#abd9e9', 0.6: '#ffffbf', 0.8: '#fdae61', 1.0: '#d7191c' }
      });
      // leaflet.heat appends its canvas on top of the quake dots; tuck it underneath and let clicks pass through.
      this.heatLayer.on('add', () => {
        const c = this.heatLayer._canvas;
        if (c) { c.style.zIndex = -1; c.style.pointerEvents = 'none'; }
      });
      this.layers.heat.addLayer(this.heatLayer);
    }

    const h1 = "server.arcgisonline";
    const h2 = "com";
    L.tileLayer(`https://${h1}.${h2}/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
      attribution: '&copy; Esri & OpenStreetMap',
      maxZoom: 16
    }).addTo(this.map);

    this.updateSolarTerminator();
  }

  setLayerVisibility(key, visible) {
    const layer = this.layers[key];
    if (!layer) return;
    if (visible && !this.map.hasLayer(layer)) this.map.addLayer(layer);
    else if (!visible && this.map.hasLayer(layer)) this.map.removeLayer(layer);
  }

  addFaultLines(geoJson) { MapLayers.renderFaultLines(this.layers.faults, geoJson); }
  updateDartBuoys(buoys, quakes) { MapLayers.renderDartBuoys(this.layers.dart, buoys, quakes); }
  updateSwarms(swarms) { MapLayers.renderSwarms(this.layers.swarms, swarms); }
  updateMagnetometers(stations) { MapLayers.renderMagnetometers(this.layers.magnetometers, stations); }
  updateSolarTerminator() { MapLayers.renderSolarTerminator(this.layers.terminator); }
  updateQuakes(quakes) {
    if (this.heatLayer) {
      // Bigger quakes weigh more, so an M5 cluster glows brighter than an M1 cluster.
      this.heatLayer.setLatLngs(quakes.map(q => [q.lat, q.lon, 0.15 + 0.85 * Math.min(1, Math.max(0, (q.mag - 1) / 6)) ** 1.5]));
    }
    MapLayers.renderQuakes(this.layers.quakes, this.layers.waves, this.markerById, quakes, this.onInspectQuake);
  }

  focusQuake(eq) {
    this.map.flyTo(Array.of(eq.lat, eq.lon), 6, { duration: 1.2 });
    const marker = this.markerById.get(eq.id);
    if (marker) setTimeout(() => marker.openPopup(), 400);
  }

  focusLocation(lat, lon, zoom = 7) {
    this.map.flyTo(Array.of(lat, lon), zoom, { duration: 1.2 });
  }
}
