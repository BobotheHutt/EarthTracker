import { CONFIG } from './config.js';

export class SensorBridge {
  constructor(onDataCallback, onStatusChange) {
    this.client = null;
    this.onData = onDataCallback;
    this.onStatusChange = onStatusChange;
  }

  connect(brokerUrl = CONFIG.mqtt.defaultBroker) {
    if (this.client) this.client.end();
    this.onStatusChange('connecting');

    this.client = mqtt.connect(brokerUrl);

    this.client.on('connect', () => {
      this.onStatusChange('connected');
      CONFIG.mqtt.topics.forEach(topic => this.client.subscribe(topic));
    });

    this.client.on('message', (topic, payload) => {
      try {
        const packet = JSON.parse(payload.toString());
        // Expected JSON format: { "ts": 1732822140.123, "sensor": "geophone_z", "val": 0.042 }
        this.onData(topic, packet);
      } catch (err) {
        console.warn('Malformed sensor packet:', topic);
      }
    });

    this.client.on('error', () => this.onStatusChange('error'));
    this.client.on('close', () => this.onStatusChange('disconnected'));
  }
}
