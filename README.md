# CanSat Ground Control Station (GCS) — v1

A single-screen, aerospace-grade telemetry dashboard for CanSat flights. Dark instrumentation aesthetic, real-time charts, packet logging, GPS trail, camera panel, and a built-in flight simulator so the entire station works with no hardware.

> **V1 scope (as requested):** live telemetry tiles + real-time charts + packet log + CSV export + ground-station health. No 3D model, no Leaflet — kept out of v1 for focus and performance.

---

## Quick start

```bash
bun install
bun run dev   # http://localhost:5173
```

No backend, radio, or camera is required. The app boots in **SIMULATION** and starts generating packets at 10 Hz.

---

## Using the station

### Simulation (default)

- App launches with `● SIMULATION — NO LIVE TELEMETRY` banner.
- Controls in the sub-header: **START / PAUSE / RESET** and speed **1× 2× 5× 10×**.
- Speed compresses the flight profile (altitude, velocity, pressure, etc.) but keeps the packet rate at ~10 Hz so graphs stay readable.
- Flight profile (~180 s loop): `STANDBY (0–8s) → ARMED → LAUNCH → ASCENT (15–40s, apogee ~905 m) → APOGEE → DESCENT (parachute) → LANDED → RECOVERY → loops`.

### LIVE / PAUSED

- **LIVE** streams everything; **PAUSED** freezes charts/table while packets still buffer in the background. Resume catches up without dropping data.

### Time window

`30s / 60s / 5min / 10min / ALL` — rolling window on all 8 graphs. Data outside the window is kept for CSV export.

### Packet monitor

- Table shows newest first, 100 visible rows; full history (up to 20,000 packets) is kept in memory and exported.
- Columns: `TIME | PKT | STATE | ALT | VEL | TEMP | VOLT | RSSI | STATUS`.

### CSV export

- **EXPORT CSV** (header) exports the full buffered history.
- **EXPORT RECENT 5K** and **EXPORT ALL CSV** in the footer/table also work.
- Headers: `timestamp, mission_time, packet_id, altitude, vertical_velocity, temperature, pressure, battery_voltage, battery_current, battery_percentage, latitude, longitude, gps_altitude, gps_satellites, acceleration_x/y/z, gyro_x/y/z, roll, pitch, yaw, rssi, state`.

### Camera

- Supports any browser-compatible URL: MJPEG, HLS (`<img>`/`<video>` via URL), or plain image endpoint.
- Set **CAMERA STREAM URL** in **Settings → Connectivity**. Empty → animated grid placeholder with `CAMERA NO SIGNAL`. The panel shows `REC • FPS • latency` and a **RECONNECT** toggle that flips `CONNECTED / NO SIGNAL`.

### GPS / Map

- Lightweight SVG trail (no external tiles, no API key). Normalizes lat/lon of the visible window, draws the flight path, ground station marker, and pulsing CanSat position.
- Footer shows `LAT / LON / GPS ALT / SATS`. Shows `GPS NO FIX` overlay when `<4` sats or stale.

### System status

- `TELEMETRY LINK • BATTERY • GPS • SIGNAL` tiles + battery bar + RSSI bars + **GROUND STATION** packet-rate/latency/buffer card.
- Link health: `PACKETS • Hz • packet loss % • LAST PACKET s ago`. After ~3.5 s without packets values freeze and show `STALE`.

### Commands

`PING`, `REQ TLM`, `CALIBRATE`, `START`, `STOP`, `RESET` — simulated ACK after ~600 ms (`CMD SENT → CMD ACK/FAILED`), and forwarded over WebSocket when in real mode.

### Alerts

- `INFO / WARNING / ERROR / CRITICAL` generated on state transitions, low battery, low sats, weak RSSI.
- Dismiss individually or **Clear**. No browser popups.

### Settings (gear icon)

- `TEAM NAME`, `MISSION NAME`, `GROUND STATION`, `TELEMETRY WEBSOCKET URL`, `CAMERA URL`, `TIME WINDOW`, `GRAPH RATE`, `SIMULATION toggle`.
- Persisted to `localStorage` (`gcs_settings_v1`). Includes an architecture diagram.

---

## Connecting real hardware (no UI rewrite needed)

```
CanSat → Radio (LoRa / XBee / Wi-Fi) → Ground receiver (ESP32 / RPi / modem)
                                      ↓
                              Backend bridge (serial → WebSocket)
                                      ↓
                           ws://host:8080/telemetry  →  GCS
```

1. Run a bridge that reads serial/radio and broadcasts JSON over WebSocket.
2. In **Settings** set `TELEMETRY WEBSOCKET URL` (e.g. `ws://192.168.1.50:8080/telemetry`) and disable **SIMULATION**.
3. The bridge may send a partial packet — missing fields are coerced with sensible defaults. Required shape (see `src/types/telemetry.ts`):

```json
{
  "timestamp": 1720000000000,
  "packetId": 1042,
  "missionTime": 32.4,
  "altitude": 542.3,
  "verticalVelocity": 8.4,
  "temperature": 23.7,
  "pressure": 95.2,
  "batteryVoltage": 7.41,
  "batteryCurrent": 0.42,
  "batteryPercentage": 67.2,
  "latitude": 12.9716,
  "longitude": 77.5946,
  "gpsAltitude": 543.1,
  "gpsSatellites": 10,
  "accelerationX": 0.12,
  "accelerationY": -0.08,
  "accelerationZ": 9.81,
  "gyroX": 1.2,
  "gyroY": -0.9,
  "gyroZ": 4.1,
  "roll": 12.4,
  "pitch": -4.2,
  "yaw": 182.3,
  "rssi": -61,
  "state": "ASCENT"
}
```

- `state` must be one of `STANDBY | ARMED | LAUNCH | ASCENT | APOGEE | DESCENT | PAYLOAD | LANDED | RECOVERY | SIMULATION | LINK_LOST`.
- Simulation and real packets flow through the **same** `ingestPacket` path — the UI never knows the source.

WebSocket client uses exponential backoff reconnect. Link loss freezes values and marks them `STALE` instead of zeroing.

---

## Architecture

```
src/
  types/telemetry.ts      TelemetryPacket, MissionState, CSV_HEADERS
  gcs/simulation.ts       generateSimPacket(elapsedSec, packetId) — physics-like profile
  gcs/useTelemetryEngine.ts  single hook: history buffer, sim loop, WS, stale, alerts, derived stats
  gcs/exportCsv.ts        exportCsv(packets, missionName)
  pages/Gcs.tsx           single-screen dashboard (header, tiles, map, camera, altitude tape, 8 charts, packet table, alerts, settings)
  index.css               aerospace dark theme (CSS variables, gcs-panel, mono-num)
```

- **History:** capped at 20,000 packets, table shows 100 visible, charts use `visiblePackets` filtered by time window.
- **Performance:** rolling buffer, `ResponsiveContainer` + `isAnimationActive={false}`, throttled UTC + stale ticks (250 ms), no chart object recreation per packet.
- **State:** `LIVE / PAUSED` keeps a snapshot so paused graphs don't drop data.

---

## Adding a new telemetry field

1. Extend `TelemetryPacket` in `src/types/telemetry.ts` and `CSV_HEADERS`.
2. Update `generateSimPacket` in `src/gcs/simulation.ts` to produce it.
3. Add ingest mapping in `useTelemetryEngine.ts` (`ws.onmessage` → `pkt`).
4. Add a `TelemetryTile` or a line in the charts in `src/pages/Gcs.tsx`.
5. Extend `exportCsv` row construction.

For a new graph: copy one entry in the `maps` array inside `Gcs.tsx` (`title / unit / keys / color`) — no other wiring needed.

---

## Replacing simulation with real telemetry

- Flip **SIMULATION OFF** in Settings. The sim interval is torn down, WS connects to `settings.wsUrl`.
- Or hardcode: set `isSim` initial to `false` in `useTelemetryEngine.ts`.
- To change the packet format, edit only the `ws.onmessage` parser; every consumer reads `TelemetryPacket`.

---

## Build

```bash
bun run build
bun run preview
```

---

## Notes

- Primary target: 1920×1080 (single viewport, dense), minimum 1280×720 (secondary panels collapse, page scrolls). Not optimized for mobile.
- No Three.js / Leaflet in v1 by design; attitude is a horizon indicator + ROLL/PITCH/YAW. The hook is ready for a future `<Canvas>` if needed.
- Auth (`/auth`, Convex) is still present in the template but the GCS is public at `/` and `/gcs` per the single-operator brief.

