const usgsQuakeHost = "earthquake." + "usgs.gov";
const usgsMagHost = "geomag." + "usgs.gov";
const noaaHost = "services.swpc." + "noaa.gov";
const irisHost = "service." + "earthscope.org";
const platesHost = "raw.githubusercontent." + "com";

export const CONFIG = {
  mapDefaults: {
    centerLat: 20.0,   // default view: whole world, centred roughly on the USA
    centerLon: -98.0
  },
  apis: {
    usgsFeed: `https://${usgsQuakeHost}/earthquakes/feed/v1.0/summary/all_day.geojson`,   // every magnitude, including below M1 (shown only on request)
    noaaKpFeed: `https://${noaaHost}/products/noaa-planetary-k-index.json`,
    noaaXrayFeed: `https://${noaaHost}/json/goes/primary/xrays-6-hour.json`,
    noaaSolarWind: `https://${noaaHost}/products/summary/solar-wind-speed.json`,
    usgsMagHost: `https://${usgsMagHost}/ws/data/`,
    irisDataselect: `https://${irisHost}/fdsnws/dataselect/1/query`,
    usgsContext: `https://${usgsQuakeHost}/earthquakes/feed/v1.0/summary/4.5_week.geojson`,   // possible mainshocks for the sequences
    // normal rates for hot zones, one per catalogue (daily); the USGS-only file is the fallback until the first is published
    background: [`https://${platesHost}/BobotheHutt/EarthTracker/data-background/backgrounds.json`,
      `https://${platesHost}/BobotheHutt/EarthTracker/data-background/background.json`],
    // the map's Historical view: every USGS quake of M4+ since 1900 (tools/build-history.mjs, served from Cloudflare R2).
    // ?historyBase=<url> overrides it (for testing against local files).
    history: new URLSearchParams(typeof location === 'object' ? location.search : '').get('historyBase') || 'https://data.earthtracker.net/history/',
    tectonicPlates: `https://${platesHost}/fraxen/tectonicplates/master/GeoJSON/PB2002_boundaries.json`
  },
  thresholds: {
    kpStormWarning: 5.0,
    solarWindStorm: 550,
    staLtaTrigger: 3.2
    // Sequences (swarms, aftershocks) and hot zones have their own settings: SEQ in js/analysis/sequences.js, HOT in hot-zones.js
  }
};
