export const CONFIG = {
  station: {
    name: "OBS-01",
    lat: 46.2804, // Update to your exact GPS latitude
    lon: -119.2752, // Update to your exact GPS longitude
    elevationMeters: 118
  },
  apis: {
    usgsFeed: "https://usgs.gov" + "/earthquakes/feed/v1.0/summary/2.5_day.geojson",
    noaaKpFeed: "https://noaa.gov" + "/products/noaa-planetary-k-index.json"
  },
  thresholds: {
    minAlertMagnitude: 4.0,
    kpStormWarning: 5.0,
    staLtaTriggerRatio: 3.5
  },
  mqtt: {
    defaultBroker: "ws://raspberrypi.local:9001",
    topics: ["station/seismic/#", "station/em/#", "station/geodesy/#", "station/env/#"]
  }
};
