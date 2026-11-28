const usgsQuakeHost = "earthquake." + "usgs.gov";
const usgsMagHost = "geomag." + "usgs.gov";
const noaaHost = "services.swpc." + "noaa.gov";
const irisHost = "service." + "earthscope.org";
const platesHost = "raw.githubusercontent." + "com";

export const CONFIG = {
  mapDefaults: {
    centerLat: 20.0,
    centerLon: 0.0,
    zoom: 2
  },
  apis: {
    usgsFeed: `https://${usgsQuakeHost}/earthquakes/feed/v1.0/summary/1.0_day.geojson`,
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
    swarmRadiusKm: 25,
    swarmMinEvents: 4,
    swarmWindowSec: 10800
  }
};
