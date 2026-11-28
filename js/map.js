import { CONFIG } from './config.js';

export class SeismicMap {
  constructor(elementId, onInspectQuake) {
    this.map = L.map(elementId).setView(Array.of(CONFIG.station.lat, CONFIG.station.lon), 3);
    this.onInspectQuake = onInspectQuake;
    this.markerById = new Map();

    this.layers = {
      quakes: L.layerGroup().addTo(this.map),
      waves: L.layerGroup().addTo(this.map),
      faults: L.layerGroup().addTo(this.map),
      magnetometers: L.layerGroup().addTo(this.map),
      terminator: L.layerGroup().addTo(this.map)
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
    }).addTo(this.map).bindPopup(`<b>Station ${CONFIG.station.name}</b><br>Reference Coordinates`);

    this.updateSolarTerminator();
  }

  setLayerVisibility(layerKey, visible) {
    const layer = this.layers[layerKey];
    if (!layer) return;
    if (visible && !this.map.hasLayer(layer)) this.map.addLayer(layer);
    else if (!visible && this.map.hasLayer(layer)) this.map.removeLayer(layer);
  }

  addFaultLines(geoJsonData) {
    if (!geoJsonData) return;
    L.geoJSON(geoJsonData, {
      style: { color: '#f97316', weight: 1.2, opacity: 0.45 }
    }).addTo(this.layers.faults);
  }

  updateMagnetometers(stations) {
    this.layers.magnetometers.clearLayers();
    stations.forEach(st => {
      const spike = Math.abs(st.currentDelta) > 15;
      const marker = L.circleMarker(Array.of(st.lat, st.lon), {
        radius: spike ? 12 : 7,
        color: '#f59e0b',
        fillColor: spike ? '#ef4444' : '#f59e0b',
        fillOpacity: 0.7,
        weight: 2
      });
      marker.bindTooltip(`${st.code}: ${st.currentDelta.toFixed(1)} nT`, { permanent: true, direction: 'top', className: 'obs-label' });
      marker.bindPopup(`<b>USGS Magnetometer (${st.code})</b><br>${st.name}<br>H-Variation: <b>${st.currentDelta.toFixed(2)} nT</b>`);
      marker.addTo(this.layers.magnetometers);
    });
  }

  updateSolarTerminator() {
    this.layers.terminator.clearLayers();
    const now = new Date();
    const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
    const declinationRad = -23.44 * Math.cos((2 * Math.PI / 365) * (dayOfYear + 10)) * (Math.PI / 180);
    const subSolarLat = declinationRad * (180 / Math.PI);
    const utcHours = now.getUTCHours() + now.getUTCMinutes() / 60;
    let subSolarLon = (12 - utcHours) * 15;
    if (subSolarLon < -180) subSolarLon += 360;
    if (subSolarLon > 180) subSolarLon -= 360;

    // Nighttime Shadow Polygon
    const nightCoords = new Array();
    for (let lon = -180; lon <= 180; lon += 5) {
      const hourAngle = (lon - subSolarLon) * (Math.PI / 180);
      const lat = Math.atan(-Math.cos(hourAngle) / Math.tan(declinationRad)) * (180 / Math.PI);
      nightCoords.push(Array.of(lat, lon));
    }
    const nightPole = declinationRad >= 0 ? -90 : 90;
    nightCoords.push(Array.of(nightPole, 180));
    nightCoords.push(Array.of(nightPole, -180));

    L.polygon(nightCoords, {
      color: 'none',
      fillColor: '#020617',
      fillOpacity: 0.38,
      interactive: false
    }).addTo(this.layers.terminator);

    // Subsolar Peak Ionospheric Heating Zone
    L.circle(Array.of(subSolarLat, subSolarLon), {
      radius: 2500000,
      color: '#facc15',
      weight: 1,
      dashArray: '4,4',
      fillColor: '#facc15',
      fillOpacity: 0.08
    }).addTo(this.layers.terminator).bindPopup('<b>Subsolar Point</b><br>Peak Dayside Ionospheric Heating');
  }

  updateQuakes(quakes) {
    this.layers.quakes.clearLayers();
    this.layers.waves.clearLayers();
    this.markerById.clear();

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
        <b>Depth:</b> ${eq.depth.toFixed(1)} km | <b>Dist:</b> ${Math.round(eq.distanceKm)} km<br>
        <b>P-Wave:</b> ${eq.pWaveEtaSec}s | <b>S-Wave:</b> ${eq.sWaveEtaSec}s
      `);

      marker.on('click', () => {
        if (this.onInspectQuake) this.onInspectQuake(eq);
      });

      marker.addTo(this.layers.quakes);
      this.markerById.set(eq.id, marker);

      if (eq.ageSec < 1200) {
        const pRadiusMeters = eq.ageSec * 6000;
        const sRadiusMeters = eq.ageSec * 3500;
        L.circle(Array.of(eq.lat, eq.lon), { radius: pRadiusMeters, color: '#38bdf8', weight: 1, fill: false, dashArray: '4,4' }).addTo(this.layers.waves);
        L.circle(Array.of(eq.lat, eq.lon), { radius: sRadiusMeters, color: '#ef4444', weight: 1.5, fill: false }).addTo(this.layers.waves);
      }
    });
  }

  focusQuake(eq) {
    this.map.flyTo(Array.of(eq.lat, eq.lon), 6, { duration: 1.2 });
    const marker = this.markerById.get(eq.id);
    if (marker) {
      setTimeout(() => marker.openPopup(), 400);
    }
  }
}
