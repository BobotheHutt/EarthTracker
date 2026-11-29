// Map tools, all off by default: scale bar, distance ruler, and distance rings around a quake.
const RING_KM = [50, 100, 250, 500];
const fmtKm = (km) => km >= 100 ? Math.round(km).toLocaleString('en-US') : km.toFixed(1);

export class MapTools {
  constructor(leafletMap, wrapperEl) {
    this.map = leafletMap;
    this.wrapper = wrapperEl;
    this.readout = document.getElementById('ruler-readout');
    this.scaleControl = null;
    this.rulerOn = false;
    this.points = new Array();
    this.measureLayer = L.layerGroup().addTo(leafletMap);
    this.ringLayer = L.layerGroup().addTo(leafletMap);
    this.ringKey = null;
    this.onChange = () => {};
    this.map.on('click', (e) => { if (this.rulerOn) this.addPoint(e.latlng); });
  }

  isActive() { return this.points.length > 0 || this.ringKey !== null; }

  // ---- scale bar ----
  setScale(on) {
    if (on && !this.scaleControl) this.scaleControl = L.control.scale({ metric: true, imperial: true, position: 'bottomright' }).addTo(this.map);
    if (!on && this.scaleControl) { this.scaleControl.remove(); this.scaleControl = null; }
  }

  // ---- ruler ----
  setRuler(on) {
    this.rulerOn = on;
    this.wrapper.classList.toggle('ruler-on', on);
    if (on) this.map.closePopup();
    this.updateReadout();
    this.onChange();
  }

  addPoint(latlng) {
    this.points.push(latlng);
    this.redrawMeasure();
    this.updateReadout();
    this.onChange();
  }

  redrawMeasure() {
    this.measureLayer.clearLayers();
    if (this.points.length > 1) {
      L.polyline(this.points, { color: '#facc15', weight: 2.5, dashArray: '6,6', interactive: false }).addTo(this.measureLayer);
    }
    this.points.forEach((p, i) => {
      L.circleMarker(p, { radius: 4, color: '#facc15', fillColor: '#020617', fillOpacity: 1, weight: 2, interactive: false })
        .addTo(this.measureLayer);
    });
  }

  totals() {
    let total = 0, last = 0;
    for (let i = 1; i < this.points.length; i++) {
      last = this.points[i - 1].distanceTo(this.points[i]) / 1000;
      total += last;
    }
    return { total, last };
  }

  updateReadout() {
    if (!this.rulerOn && this.points.length === 0) { this.readout.hidden = true; return; }
    this.readout.hidden = false;
    if (this.points.length === 0) { this.readout.textContent = 'Ruler on: click the map to start measuring'; return; }
    if (this.points.length === 1) { this.readout.textContent = 'Click another point to measure'; return; }
    const { total, last } = this.totals();
    this.readout.textContent = `${fmtKm(total)} km (${fmtKm(total * 0.621371)} mi)` +
      (this.points.length > 2 ? ` • last leg ${fmtKm(last)} km` : '');
  }

  clearMeasure() {
    this.points = new Array();
    this.measureLayer.clearLayers();
    this.updateReadout();
  }

  // ---- distance rings around a quake ----
  ringsFor(lat, lon) { return `${lat.toFixed(4)},${lon.toFixed(4)}`; }
  hasRings(lat, lon) { return this.ringKey === this.ringsFor(lat, lon); }

  toggleRings(lat, lon, drawLon = lon) {
    const key = this.ringsFor(lat, lon);
    const wasOn = this.ringKey === key;
    this.clearRings();
    if (!wasOn) {
      this.ringKey = key;
      RING_KM.forEach(km => {
        L.circle([lat, drawLon], { radius: km * 1000, color: '#e2e8f0', weight: 1, opacity: 0.85, dashArray: '3,6', fill: false, interactive: false })
          .addTo(this.ringLayer);
        const labelLat = Math.min(84, lat + km / 111.32);
        L.marker([labelLat, drawLon], {
          interactive: false, keyboard: false,
          icon: L.divIcon({ className: 'ring-label', html: `${km} km`, iconSize: [48, 16], iconAnchor: [24, 8] })
        }).addTo(this.ringLayer);
      });
    }
    this.onChange();
    return !wasOn;
  }

  clearRings() { this.ringLayer.clearLayers(); this.ringKey = null; }

  clearAll() {
    this.clearMeasure();
    this.clearRings();
    this.onChange();
  }
}
