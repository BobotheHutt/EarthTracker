import json
import time
from collections import deque
from datetime import datetime, timezone
import numpy as np
import paho.mqtt.client as mqtt
from github_archiver import archive_event

# Configuration & Trigger Thresholds
BROKER_HOST = "localhost"
BROKER_PORT = 1883
STA_WINDOW = 20        # ~2 seconds at 10 Hz
LTA_WINDOW = 200       # ~20 seconds at 10 Hz
STA_LTA_THRESHOLD = 3.5
COOLDOWN_SECONDS = 120

# Rolling Data Buffers
buffers = {
    "geophone": deque(maxlen=LTA_WINDOW),
    "accel": deque(maxlen=LTA_WINDOW),
    "infrasound": deque(maxlen=LTA_WINDOW),
    "magnetometer": deque(maxlen=LTA_WINDOW),
    "vlf": deque(maxlen=LTA_WINDOW),
}

# Latest Slow-Sensor Readings
slow_state = {
    "gnss_mm": 0.0,
    "tilt_urad": 0.0,
    "radon_bq": 0.0,
    "water_kpa": 101.3,
}

last_trigger_time = 0.0


def compute_sta_lta(samples):
    if len(samples) < LTA_WINDOW:
        return 0.0
    arr = np.abs(np.array(samples, dtype=float))
    lta = np.mean(arr)
    sta = np.mean(arr[-STA_WINDOW:])
    return float(sta / (lta + 1e-9))


def evaluate_fusion(client):
    global last_trigger_time
    now = time.time()
    if now - last_trigger_time < COOLDOWN_SECONDS:
        return

    geo_ratio = compute_sta_lta(buffers["geophone"])
    accel_ratio = compute_sta_lta(buffers["accel"])
    infra_ratio = compute_sta_lta(buffers["infrasound"])
    mag_ratio = compute_sta_lta(buffers["magnetometer"])
    vlf_ratio = compute_sta_lta(buffers["vlf"])

    # Require primary ground motion trigger
    if geo_ratio < STA_LTA_THRESHOLD and accel_ratio < STA_LTA_THRESHOLD:
        return

    # Score supporting multi-sensor evidence
    correlations = []
    confidence = 40

    if geo_ratio >= STA_LTA_THRESHOLD and accel_ratio >= 2.5:
        correlations.append("Dual-Seismic (Geophone + MEMS)")
        confidence += 25
    if infra_ratio >= 2.5:
        correlations.append("Infrasound Acoustic Wave")
        confidence += 15
    if mag_ratio >= 2.5 or vlf_ratio >= 2.5:
        correlations.append("EM / Ionospheric Perturbation")
        confidence += 10
    if abs(slow_state["tilt_urad"]) > 0.5 or abs(slow_state["gnss_mm"]) > 2.0:
        correlations.append("Crustal Tilt / GNSS Offset")
        confidence += 10

    # Publish live fusion alert to the web dashboard
    alert_payload = {
        "ts": now,
        "status": "CONFIRMED SEISMIC EVENT" if confidence >= 65 else "LOCAL VIBRATION ANOMALY",
        "confidence": confidence,
        "sta_lta_geo": round(geo_ratio, 2),
        "correlations": correlations,
    }
    client.publish("station/fusion/alert", json.dumps(alert_payload))

    # Archive confirmed multi-sensor events to GitHub
    if confidence >= 65:
        last_trigger_time = now
        event_record = {
            "id": f"EVT-{int(now)}",
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "confidence_pct": confidence,
            "sta_lta_geophone": round(geo_ratio, 2),
            "sta_lta_accel": round(accel_ratio, 2),
            "sta_lta_infrasound": round(infra_ratio, 2),
            "correlations": correlations,
            "slow_sensors": dict(slow_state),
        }
        print(f"[EVENT CONFIRMED] Archiving {event_record['id']}...")
        try:
            archive_event(event_record)
        except Exception as err:
            print(f"[ARCHIVE ERROR] {err}")


def on_connect(client, userdata, flags, rc):
    print("Connected to MQTT Broker with result code", rc)
    client.subscribe("station/#")


def on_message(client, userdata, msg):
    topic = msg.topic
    try:
        packet = json.loads(msg.payload.decode("utf-8"))
        val = float(packet.get("val", 0.0))
    except Exception:
        return

    if "geophone" in topic:
        buffers["geophone"].append(val)
        evaluate_fusion(client)
    elif "accel" in topic:
        buffers["accel"].append(val)
    elif "infrasound" in topic:
        buffers["infrasound"].append(val)
    elif "magnetometer" in topic:
        buffers["magnetometer"].append(val)
    elif "vlf" in topic:
        buffers["vlf"].append(val)
    elif "gnss" in topic:
        slow_state["gnss_mm"] = val
    elif "tilt" in topic:
        slow_state["tilt_urad"] = val
    elif "radon" in topic:
        slow_state["radon_bq"] = val
    elif "water" in topic:
        slow_state["water_kpa"] = val


if __name__ == "__main__":
    client = mqtt.Client()
    client.on_connect = on_connect
    client.on_message = on_message
    client.connect(BROKER_HOST, BROKER_PORT, 60)
    print("Multi-Sensor Fusion Engine running...")
    client.loop_forever()
