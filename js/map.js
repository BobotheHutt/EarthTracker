import { CONFIG } from './config.js';

export class SeismicMap {
  constructor(elementId) {
    this.map = L.map(elementId).setView([CONFIG.station.lat, CONFIG.station.lon], 3);
    this.quakeLayer = L.layerGroup().addTo(this.map);

    const h1 = "server.arcgisonline";
    const h2 = "com";
    const tileUrl = `https://${h1}.${h2}/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`;

    L.tileLayer(tileUrl, {
      attribution: '&copy; Esri & OpenStreetMap',
      maxZoom: 16
    }).addTo(this.map);

    // Reference Location Pin
    L.circleMarker([CONFIG.station.lat, CONFIG.station.lon], {
      radius: 6,
      color: '#10b981',
      fillColor: '#10b981',
      fillOpacity: 1
    }).addTo(this.map).bindPopup(`<b>Reference Point (${CONFIG.station.name})</b>`);
  }

  updateQuakes(quakes) {
    this.quakeLayer.clearLayers();

    quakes.forEach(eq => {
      const color = eq.mag >= 5.0 ? '#ef4444' : eq.mag >= 4.0 ? '#f59e0b' : '#38bdf8';
      const marker = L.circleMarker([eq.lat, eq.lon], {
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

      marker.addTo(this.quakeLayer);
    });
  }
}
