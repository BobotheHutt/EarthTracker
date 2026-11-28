import { CONFIG } from './config.js';

export class SeismicMap {
  constructor(elementId) {
    this.map = L.map(elementId).setView([CONFIG.station.lat, CONFIG.station.lon], 3);
    this.quakeLayer = L.layerGroup().addTo(this.map);
    this.waveLayer = L.layerGroup().addTo(this.map);

    const h1 = "server.arcgisonline";
    const h2 = "com";
    const tileUrl = `https://${h1}.${h2}/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`;

    L.tileLayer(tileUrl, {
      attribution: '&copy; Esri & OpenStreetMap',
      maxZoom: 16
    }).addTo(this.map);

    L.circleMarker([CONFIG.station.lat, CONFIG.station.lon], {
      radius: 7,
      color: '#10b981',
      fillColor: '#10b981',
      fillOpacity: 1
    }).addTo(this.map).bindPopup(`<b>Station ${CONFIG.station.name}</b><br>Virtual Fusion Hub`);
  }

  addFaultLines(geoJsonData) {
    if (!geoJsonData) return;
    L.geoJSON(geoJsonData, {
      style: { color: '#f97316', weight: 1.2, opacity: 0.45 }
    }).addTo(this.map);
  }

  updateQuakes(quakes) {
    this.quakeLayer.clearLayers();
    this.waveLayer.clearLayers();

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

      // Draw expanding P-wave and S-wave rings for events under 20 minutes old
      if (eq.ageSec < 1200) {
        const pRadiusMeters = eq.ageSec * 6000;
        const sRadiusMeters = eq.ageSec * 3500;
        L.circle([eq.lat, eq.lon], { radius: pRadiusMeters, color: '#38bdf8', weight: 1, fill: false, dashArray: '4,4' }).addTo(this.waveLayer);
        L.circle([eq.lat, eq.lon], { radius: sRadiusMeters, color: '#ef4444', weight: 1.5, fill: false }).addTo(this.waveLayer);
      }
    });
  }
}
