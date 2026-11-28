const wsHost = "www.seismicportal." + "eu";

export class LiveSeismicStream {
  constructor(onNewQuake) {
    this.onNewQuake = onNewQuake;
    this.ws = null;
  }

  connect() {
    try {
      this.ws = new WebSocket(`wss://${wsHost}/standing_order/websocket`);
      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.action !== 'create' && msg.action !== 'update') return;
          const props = msg.data?.properties;
          const coords = msg.data?.geometry?.coordinates;
          if (!props || !coords) return;

          const timeMs = new Date(props.time).getTime();
          const quake = {
            id: props.source_id || msg.data.id,
            mag: parseFloat(props.mag),
            place: props.flynn_region || 'Live Push Event',
            time: timeMs,
            url: `https://seismicportal.eu{props.unid}`,
            felt: 0,
            tsunami: 0,
            alert: 'none',
            magType: props.magtype || 'm',
            ageSec: Math.max(0, (Date.now() - timeMs) / 1000),
            lon: parseFloat(coords.at(0)),
            lat: parseFloat(coords.at(1)),
            depth: parseFloat(coords.at(2) || 10)
          };
          if (this.onNewQuake) this.onNewQuake(quake);
        } catch {
          // Ignore malformed push packets
        }
      };

      this.ws.onclose = () => setTimeout(() => this.connect(), 15000);
    } catch {
      // Fallback to 60s REST polling if WebSocket blocked
    }
  }
}
