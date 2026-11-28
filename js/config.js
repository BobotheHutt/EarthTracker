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
    nearestIrisNet: "UW",
    nearestIrisSta: "RATT",
    nearestMagObs: "NEW" // Newport, WA USGS Geomagnetic Observatory
  },
  apis: {
    usgsFeed: `https://${usgsQuakeHost}/earthquakes/feed/v1.0/summary/2.5_day.geojson`,
    noaaKpFeed: `https://${noaaHost}/products/noaa-planetary-k-index.json`,
    noaaXrayFeed: `https://${noaaHost}/json/goes/primary/xrays-6-hour.json`,
    usgsMagFeed: `https://${usgsMagHost}/ws/data/?id=NEW&type=variation&elements=H&sampling_period=60`,
    irisWaveFeed: `https://${irisHost}/fdsnws/dataselect/1/query`,
    tectonicPlates: `https://${platesHost}/fraxen/tectonicplates/master/GeoJSON/PB2002_boundaries.json`
  },
  thresholds: {
    kpStormWarning: 5.0,
    staLtaTriggerRatio: 3.2
  }
};
