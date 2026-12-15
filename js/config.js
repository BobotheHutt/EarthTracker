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
    tectonicPlates: `https://${platesHost}/fraxen/tectonicplates/master/GeoJSON/PB2002_boundaries.json`
  },
  thresholds: {
    kpStormWarning: 5.0,
    solarWindStorm: 550,
    staLtaTrigger: 3.2,
    // "Hot zone": dense, current activity (any magnitude): 4+ quakes within 25 km in the last 3 hours.
    hotZoneRadiusKm: 25,
    hotZoneMinEvents: 4,
    hotZoneWindowSec: 10800,
    // "Swarm": a notable sequence of larger quakes: 3+ M4.0+ quakes within 75 km in the last 24 hours.
    swarmMinMag: 4.0,
    swarmRadiusKm: 75,
    swarmMinEvents: 3,
    swarmWindowSec: 86400
  }
};
