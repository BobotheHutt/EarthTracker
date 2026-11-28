const usgsQuakeHost = "earthquake." + "usgs.gov";
const usgsMagHost = "geomag." + "usgs.gov";
const noaaHost = "services.swpc." + "noaa.gov";
const irisHost = "service." + "iris.edu";
const platesHost = "raw.githubusercontent." + "com";

export const CONFIG = {
  station: {
    name: "OBS-RICHLAND",
    lat: 46.2804,
    lon: -119.2752,
    irisNet: "UW",
    irisSta: "RATT",
    irisCha: "BHZ"
  },
  apis: {
    usgsFeed: `https://${usgsQuakeHost}/earthquakes/feed/v1.0/summary/1.0_day.geojson`,
    noaaKpFeed: `https://${noaaHost}/products/noaa-planetary-k-index.json`,
    noaaXrayFeed: `https://${noaaHost}/json/goes/primary/xrays-6-hour.json`,
    noaaSolarWind: `https://${noaaHost}/products/summary/solar-wind-speed.json`,
    usgsMagHost: `https://${usgsMagHost}/ws/data/`,
    irisTimeseries: `https://${irisHost}/irisws/timeseries/1/query`,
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
