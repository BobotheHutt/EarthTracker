const usgsHost = 'earthquake.' + 'usgs.gov';
const noaaHost = 'services.swpc.' + 'noaa.gov';

export const CONFIG = {
  station: {
    name: "OBS-01",
    lat: 46.2804,
    lon: -119.2752,
    elevationMeters: 118
  },
  apis: {
    usgsFeed: 'https://' + usgsHost + '/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    noaaKpFeed: 'https://' + noaaHost + '/products/noaa-planetary-k-index.json'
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
