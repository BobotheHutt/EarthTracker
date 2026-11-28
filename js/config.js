export const CONFIG = {
  station: {
    name: "OBS-01",
    lat: 46.2804,
    lon: -119.2752,
    elevationMeters: 118
  },
  apis: {
    usgsFeed: ['https:/', 'earthquake.usgs.gov', 'earthquakes', 'feed', 'v1.0', 'summary', '2.5_day.geojson'].join('/'),
    noaaKpFeed: ['https:/', 'services.swpc.noaa.gov', 'products', 'noaa-planetary-k-index.json'].join('/')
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
