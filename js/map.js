import { CONFIG } from './config.js';

export class SeismicMap {
  constructor(elementId) {
    this.map = L.map(elementId).setView(Array.of(CONFIG.station.lat, CONFIG.station.lon), 3);
    this.layers = {
      quakes: L.layerGroup().addTo(this.map),
      waves: L.layerGroup().addTo(this.map),
      faults: L.layerGroup().addTo(this.map)
    };

    const h1 = "server.arcgisonline";
    const h2 = "com";
    const tileUrl = `https://${h1}.${h2}/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`;

    L.tileLayer(tileUrl, {
      attribution: '&copy; Esri & OpenStreetMap',
      maxZoom: 16
    }).addTo(this.map);

    L.circleMarker(Array.of(CONFIG.station.lat, CONFIG.station.lon), {
      radius: 7,
      color: '#10b981',
      fillColor: '#10b981',
      fillOpacity: 1
    }).addTo(this.map).bindPopup(`<b>Station ${CONFIG.station.name}</b><br>Virtual Fusion Hub`);
  }

  setLayerVisibility(layerKey, visible) {
    const layer = this.layers[layerKey];
    if (!layer) return;
    if (visible && !this.map.hasLayer(layer)) {
      this.map.addLayer(layer);
    } else if (!visible && this.map.hasLayer(layer)) {
      this.map.removeLayer(layer);
    }
  }

  addFaultLines(geoJsonData) {
    if (!geoJsonData) return;
    L.geoJSON(geoJsonData, {
      style: { color: '#f97316', weight: 1.2, opacity: 0.45 }
    }).addTo(this.layers.faults);
  }

  updateQuakes(quakes) {
    this.layers.quakes.clearLayers();
    this.layers.waves.clearLayers();

    quakes.forEach(eq => {
      const color = eq.mag >= 5.0 ? '#ef4444' : eq.mag >= 4.0 ? '#f59e0b' : '#38bdf8';
      const marker = L.circleMarker(Array.of(eq.lat, eq.lon), {
        radius: Math.max(5, eq.mag * 2.6),
        color,
        fillColor: color,
        fillOpacity: 0.55,
        weight: 1.5
      });

      marker.bindPopup(`
        <strong>M${eq.mag.toFixed(1)}</strong> — ${eq.place}<br>
        <b>Depth:</b> ${eq.depth.toFixed(1)} km<br>
        <b>Distance:</b> ${Math.round(eq.distanceKm)} km<br>
        <b>P-Wave Travel:</b> ${eq.pWaveEtaSec}s | <b>S-Wave:</b> ${eq.sWaveEtaSec}s
      `);
      marker.addTo(this.layers.quakes);

      if (eq.ageSec < 1200) {
        const pRadiusMeters = eq.ageSec * 6000;
        const sRadiusMeters = eq.ageSec * 3500;
        L.circle(Array.of(eq.lat, eq.lon), { radius: pRadiusMeters, color: '#38bdf8', weight: 1, fill: false, dashArray: '4,4' }).addTo(this.layers.waves);
        L.circle(Array.of(eq.lat, eq.lon), { radius: sRadiusMeters, color: '#ef4444', weight: 1.5, fill: false }).addTo(this.layers.waves);
      }
    });
  }
}
