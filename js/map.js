import { CONFIG } from './config.js';

export class SeismicMap {
  constructor(elementId) {
    this.map = L.map(elementId).setView([CONFIG.station.lat, CONFIG.station.lon], 3);
    this.quakeLayer = L.layerGroup().addTo(this.map);

    const tileHost = '{s}.basemaps.' + 'cartocdn.com';
    const tileUrl = 'https://' + tileHost + '/dark_all/{z}/{x}/{y}{r}.png';

    L.tileLayer(tileUrl, {
      attribution: '&copy; OpenStreetMap & CARTO',
      maxZoom: 18
    }).addTo(this.map);

    L.circleMarker([CONFIG.station.lat, CONFIG.station.lon], {
      radius: 7,
      color: '#10b981',
      fillColor: '#10b981',
      fillOpacity: 1
    }).addTo(this.map).bindPopup(`<b>Station ${CONFIG.station.name}</b><br>Home Observatory`);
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
        <b>Distance to Station:</b> ${Math.round(eq.distanceKm)} km<br>
        <b>Est. P-Wave Travel:</b> ${eq.pWaveEtaSec}s | <b>S-Wave:</b> ${eq.sWaveEtaSec}s
      `);

      marker.addTo(this.quakeLayer);
    });
  }
}
