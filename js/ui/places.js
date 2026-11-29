// Quick-pick places. Grouped in the dialog by their CURRENT UTC offset (worked out in the browser from the
// time zone, so daylight saving is handled). zoom: how close to fly (6 ~ a metro area, 5 ~ a region).
export const PLACES = [
  { name: 'Honolulu, HI', tz: 'Pacific/Honolulu', lat: 21.31, lon: -157.86, zoom: 6 },
  { name: 'Anchorage, AK', tz: 'America/Anchorage', lat: 61.22, lon: -149.90, zoom: 6 },
  { name: 'Seattle, WA', tz: 'America/Los_Angeles', lat: 47.61, lon: -122.33, zoom: 6 },
  { name: 'Portland, OR', tz: 'America/Los_Angeles', lat: 45.52, lon: -122.68, zoom: 6 },
  { name: 'San Francisco, CA', tz: 'America/Los_Angeles', lat: 37.77, lon: -122.42, zoom: 6 },
  { name: 'Los Angeles, CA', tz: 'America/Los_Angeles', lat: 34.05, lon: -118.24, zoom: 6 },
  { name: 'Vancouver, BC', tz: 'America/Vancouver', lat: 49.28, lon: -123.12, zoom: 6 },
  { name: 'Phoenix, AZ', tz: 'America/Phoenix', lat: 33.45, lon: -112.07, zoom: 6 },
  { name: 'Salt Lake City, UT', tz: 'America/Denver', lat: 40.76, lon: -111.89, zoom: 6 },
  { name: 'Denver, CO', tz: 'America/Denver', lat: 39.74, lon: -104.99, zoom: 6 },
  { name: 'Mexico City, MX', tz: 'America/Mexico_City', lat: 19.43, lon: -99.13, zoom: 6 },
  { name: 'Chicago, IL', tz: 'America/Chicago', lat: 41.88, lon: -87.63, zoom: 6 },
  { name: 'Houston, TX', tz: 'America/Chicago', lat: 29.76, lon: -95.37, zoom: 6 },
  { name: 'Memphis, TN (New Madrid zone)', tz: 'America/Chicago', lat: 35.15, lon: -90.05, zoom: 6 },
  { name: 'San José, Costa Rica', tz: 'America/Costa_Rica', lat: 9.93, lon: -84.08, zoom: 6 },
  { name: 'New York, NY', tz: 'America/New_York', lat: 40.71, lon: -74.01, zoom: 6 },
  { name: 'Toronto, ON', tz: 'America/Toronto', lat: 43.65, lon: -79.38, zoom: 6 },
  { name: 'Miami, FL', tz: 'America/New_York', lat: 25.76, lon: -80.19, zoom: 6 },
  { name: 'Bogotá, Colombia', tz: 'America/Bogota', lat: 4.71, lon: -74.07, zoom: 6 },
  { name: 'Lima, Peru', tz: 'America/Lima', lat: -12.05, lon: -77.04, zoom: 6 },
  { name: 'San Juan, Puerto Rico', tz: 'America/Puerto_Rico', lat: 18.47, lon: -66.11, zoom: 6 },
  { name: 'Santiago, Chile', tz: 'America/Santiago', lat: -33.45, lon: -70.67, zoom: 6 },
  { name: 'Buenos Aires, Argentina', tz: 'America/Argentina/Buenos_Aires', lat: -34.60, lon: -58.38, zoom: 6 },
  { name: 'São Paulo, Brazil', tz: 'America/Sao_Paulo', lat: -23.55, lon: -46.63, zoom: 6 },
  { name: 'Reykjavík, Iceland', tz: 'Atlantic/Reykjavik', lat: 64.15, lon: -21.94, zoom: 6 },
  { name: 'London, UK', tz: 'Europe/London', lat: 51.51, lon: -0.13, zoom: 6 },
  { name: 'Lisbon, Portugal', tz: 'Europe/Lisbon', lat: 38.72, lon: -9.14, zoom: 6 },
  { name: 'Rome, Italy', tz: 'Europe/Rome', lat: 41.90, lon: 12.50, zoom: 6 },
  { name: 'Athens, Greece', tz: 'Europe/Athens', lat: 37.98, lon: 23.73, zoom: 6 },
  { name: 'Cairo, Egypt', tz: 'Africa/Cairo', lat: 30.04, lon: 31.24, zoom: 6 },
  { name: 'Johannesburg, South Africa', tz: 'Africa/Johannesburg', lat: -26.20, lon: 28.05, zoom: 6 },
  { name: 'Istanbul, Türkiye', tz: 'Europe/Istanbul', lat: 41.01, lon: 28.98, zoom: 6 },
  { name: 'Tehran, Iran', tz: 'Asia/Tehran', lat: 35.69, lon: 51.39, zoom: 6 },
  { name: 'Karachi, Pakistan', tz: 'Asia/Karachi', lat: 24.86, lon: 67.01, zoom: 6 },
  { name: 'Delhi, India', tz: 'Asia/Kolkata', lat: 28.61, lon: 77.21, zoom: 6 },
  { name: 'Kathmandu, Nepal', tz: 'Asia/Kathmandu', lat: 27.72, lon: 85.32, zoom: 6 },
  { name: 'Bangkok, Thailand', tz: 'Asia/Bangkok', lat: 13.76, lon: 100.50, zoom: 6 },
  { name: 'Jakarta, Indonesia', tz: 'Asia/Jakarta', lat: -6.21, lon: 106.85, zoom: 6 },
  { name: 'Beijing, China', tz: 'Asia/Shanghai', lat: 39.90, lon: 116.41, zoom: 6 },
  { name: 'Taipei, Taiwan', tz: 'Asia/Taipei', lat: 25.03, lon: 121.57, zoom: 6 },
  { name: 'Manila, Philippines', tz: 'Asia/Manila', lat: 14.60, lon: 120.98, zoom: 6 },
  { name: 'Seoul, South Korea', tz: 'Asia/Seoul', lat: 37.57, lon: 126.98, zoom: 6 },
  { name: 'Tokyo, Japan', tz: 'Asia/Tokyo', lat: 35.68, lon: 139.69, zoom: 6 },
  { name: 'Sydney, Australia', tz: 'Australia/Sydney', lat: -33.87, lon: 151.21, zoom: 6 },
  { name: 'Wellington, New Zealand', tz: 'Pacific/Auckland', lat: -41.29, lon: 174.78, zoom: 6 },
  { name: 'Auckland, New Zealand', tz: 'Pacific/Auckland', lat: -36.85, lon: 174.76, zoom: 6 },
  { name: 'Suva, Fiji', tz: 'Pacific/Fiji', lat: -18.14, lon: 178.44, zoom: 6 },
  { name: "Nuku'alofa, Tonga", tz: 'Pacific/Tongatapu', lat: -21.14, lon: -175.20, zoom: 6 }
];

// Current UTC offset of a time zone, in minutes (null if the browser can't tell).
export function offsetMinutes(tz, date = new Date()) {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' })
      .formatToParts(date).find(p => p.type === 'timeZoneName')?.value || '';
    if (part === 'GMT') return 0;
    const m = part.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (!m) return null;
    return (m[1] === '-' ? -1 : 1) * (parseInt(m[2], 10) * 60 + parseInt(m[3] || '0', 10));
  } catch { return null; }
}

export function formatOffset(mins) {
  const sign = mins < 0 ? '−' : '+';
  const a = Math.abs(mins);
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}
