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
      terminator: L.layerGroup().addTo(this.map)
    };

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
