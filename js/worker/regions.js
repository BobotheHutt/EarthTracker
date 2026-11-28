export const TECTONIC_REGIONS = Array.of(
  { id: 'pnw', name: 'Pacific Northwest / Cascadia', lat: 46.5, lon: -122.0, radiusKm: 850 },
  { id: 'cal', name: 'California / Nevada', lat: 36.5, lon: -119.5, radiusKm: 750 },
  { id: 'ak', name: 'Alaska / Aleutians', lat: 61.0, lon: -150.0, radiusKm: 1400 },
  { id: 'carib', name: 'Caribbean / Puerto Rico Trench', lat: 18.5, lon: -66.5, radiusKm: 900 },
  { id: 'med', name: 'Euro-Mediterranean / North Africa', lat: 38.0, lon: 18.0, radiusKm: 1800 },
  { id: 'himalaya', name: 'Himalayan / Central Asia Belt', lat: 32.0, lon: 85.0, radiusKm: 1800 },
  { id: 'sunda', name: 'Indonesia / Sunda Trench', lat: -4.0, lon: 115.0, radiusKm: 1800 },
  { id: 'jp', name: 'Japan / Kuril Trench', lat: 37.5, lon: 141.0, radiusKm: 1200 },
  { id: 'wpac', name: 'Western Pacific / Mariana', lat: 14.0, lon: 145.0, radiusKm: 1100 },
  { id: 'tonga', name: 'New Zealand / Tonga-Kermadec', lat: -30.0, lon: -178.0, radiusKm: 1600 },
  { id: 'sa', name: 'Andes / South America', lat: -22.0, lon: -70.0, radiusKm: 1800 },
  { id: 'hi', name: 'Hawaiian Hotspot', lat: 19.5, lon: -155.5, radiusKm: 400 }
);

export function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function classifyRegion(lat, lon) {
  for (const reg of TECTONIC_REGIONS) {
    if (distanceKm(lat, lon, reg.lat, reg.lon) <= reg.radiusKm) {
      return reg;
    }
  }
  return { id: 'global', name: 'Global / Oceanic', lat, lon, radiusKm: 0 };
}
