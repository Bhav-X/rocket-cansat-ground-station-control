# Rocket/CanSat Ground Station Control

**Version 1.0** — an aerospace-style Mission Control for a CanSat or model-rocket programme: dense live
telemetry, grouped flight graphs, air-quality and wind analysis, packet diagnostics, and a black-box player
that replays a recorded flight through the same screens as a live one.

Everything runs in the browser. There is no backend to deploy and no database requirement — the station
speaks WebSocket, Web Serial, and CSV/JSON recordings.

## Live site

The public copy of the ground station is hosted on GitHub Pages — open it and it boots into labelled
simulation, no install needed:

**https://bhav-x.github.io/rocket-cansat-ground-station-control/gcs/**

That page is a static build of this repository, published to the `gh-pages` branch. A separate Freebuff
deployment of the same build is used to verify changes before they are published there.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
node scripts/verify-telemetry.mjs   # parser / recording / bridge verification
```

To try the black-box player without hardware, load
[`artifacts/blackbox-clock.csv`](artifacts/blackbox-clock.csv) in the Playback tab. The station otherwise
boots in **SIMULATION** with a physics-derived flight from the Flight Plan, so every screen can be
demonstrated without hardware. Simulation is always labelled; nothing simulated is presented as a
measurement.

---

## 1. Mission Control (first screen)

The opening screen answers, without tabbing: what phase, how high, how long, what environment, where,
is the link healthy, what does the camera see, and how far through the flight are we.

| Area | Contents |
| --- | --- |
| Status band | Flight phase, mission clock (T±), mission name, ground station, source badge, phase timeline, progress, apogee |
| Altitude panel | Barometric altitude (large), AGL, GNSS altitude, sparkline, apogee, GNSS fix state |
| Link & comms | Packets received/valid, rate, loss %, gap count, last-packet interval, RSSI with bar meter |
| Camera | Prominent feed panel (MJPEG / still JPEG / MP4 / WebM), HUD overlay with mission time, fullscreen, reconnect |
| Flight vector | Vertical speed, acceleration magnitude + AZ, velocity sparkline |
| Attitude | Mini artificial horizon plus roll / pitch / yaw |
| Environment | Temperature, pressure, and — **only when reported** — humidity, air quality, wind direction/speed |
| Power | Pack voltage, charge %, current, per-cell voltage |
| Ground track | GPS flight path (colour-coded by altitude), GS marker, live position, predicted path |
| Sensor health | Per-subsystem OK / WARN / STALE / ABSENT, link source summary |
| Event log | Latest events with mission time and category |
| Inline trends | Altitude, temperature, battery voltage, payload channels |

Missing channels are hidden and explicitly called out. A payload without a humidity sensor never shows a
humidity number.

---

## 2. Screens

| Tab | Purpose |
| --- | --- |
| **Mission Control** | Overview described above |
| **Telemetry** | Every decoded field with its data-source badge (LIVE / SIM / REC / PRED) |
| **Attitude** | Artificial horizon, CSS-3D vehicle model, gyro/accel, IMU health |
| **Graphs** | Grouped plots: Flight Dynamics, Environmental, Gas/PPM, GNSS, Wind, Power, Communications. Scroll to zoom, drag to pan, double-click to reset, legend to toggle series, optional prediction overlay |
| **GNSS / Map** | Large ground track with predicted path, fix quality, distance/bearing from the pad, recent fixes, copy-coordinates for recovery |
| **PPM Sensors** | Air-quality channels with LIVE, ALT PROFILE and 3D CLOUD views; per-channel calibration; current/min/max/average, history |
| **Wind Analysis** | Digital compass, direction history, polar wind rose, statistics, and a separate derived descent-drift estimate |
| **Timeline & Events** | Phase gantt with durations, filterable event log, recorded statistics |
| **Black Box** | CSV/JSON upload, transport, mission summary, recording format reference |
| **Packet Monitor** | Packet table, arrival-rate graph, invalid/duplicate/gap counters |
| **Serial Monitor** | Bridge/firmware console output |
| **Prediction** | Physics-based pre-flight / adaptive / fallback trajectory |
| **Flight Plan** | Vehicle, parachute, launch and environment model |
| **System** | Link configuration (WebSocket, USB radio, camera), diagnostics, sensor matrix, buffer state, station settings |

**Presentation mode** (header → PRESENT, `Esc` to exit) shows only phase, clock, altitude, camera, key
channels, progress, link health and the altitude trace — sized for a projector.

---

## 3. Data provenance — enforced, not decorative

| Source | Badge | Meaning |
| --- | --- | --- |
| Live radio | `LIVE` | Measured values received from the vehicle/ground station |
| Physics model | `SIM` | Synthetic from the Flight Plan; not a real flight |
| Recording | `REC` | Measured values from an imported flight file, replayed |
| Prediction | `PRED` | Model output from the Flight Plan, never mixed into measured series |

Rules built into the implementation:

- A frame with no recognised telemetry field is **rejected** and counted as invalid — never zero-filled into the charts.
- Optional sensors (humidity, air quality, wind) stay absent until a packet carries them.
- Air-quality name, measurand and unit are operator-configured; calibration is display-only, CSV keeps raw values.
- Wind speed is never estimated from vehicle yaw.
- Derived values (descent wind, altitude-band statistics, phase inference) are labelled as derived.
- Playback is isolated from live ingestion; stopping playback restores the previous mode.

---

## 4. Connecting a real ground station

```
CanSat → radio receiver → ground-station bridge → WebSocket → this dashboard
```

Only one hop needs software you write: the bridge (serial/radio → WebSocket). Two supported paths:

### A. WebSocket bridge (recommended)

Any process that emits newline-delimited JSON over WebSocket works. A dependency-free bridge is included:

```bash
# terminal 1 — broadcast whatever arrives on stdin to ws://localhost:8080/telemetry
node bridge/ws-bridge.mjs --port 8080

# terminal 2 — feed it the radio
cat /dev/ttyUSB0 | node bridge/ws-bridge.mjs --port 8080
# or from an ESP32/RPi HTTP/Serial producer, or replay a captured log:
node bridge/ws-bridge.mjs --port 8080 --replay flight.jsonl --rate 5
```

Then in **System → Ground Station Link**: set the URL (e.g. `ws://192.168.1.50:8080/telemetry`) and press
**LIVE LINK**. `GET /health` reports client count and line counters.

The bridge also accepts `key=value` lines (`alt=302.4,vspeed=5.1,state=ASCENT`), so simple Arduino
`Serial.println` output works unchanged through a serial-to-stdin pipe.

### B. USB radio directly in the browser (Web Serial)

Chrome/Edge on `https` or `localhost` can open the receiver's serial port with no bridge at all:
**System → Direct USB Radio → CONNECT RADIO** (select baud; default 115200). Expected input is
newline-delimited JSON or `key=value` telemetry.

### C. Existing WebSocket endpoint

Any receiver that already speaks WebSocket (ESP32, Raspberry Pi, Node, Python) only needs the packet shape
below. Reconnection uses exponential backoff (1 s → 30 s); values freeze to `STALE` after 3.5 s without a
packet instead of resetting to zero.

### Packet shape

Canonical frame (all fields optional except a recognisable measurement):

```json
{
  "timestamp": 1720000000000,
  "packetId": 1042,
  "missionTime": 32.4,
  "altitude": 542.3,
  "verticalVelocity": 8.4,
  "temperature": 23.7,
  "pressure": 95.2,
  "humidity": 61.2,
  "batteryVoltage": 7.41,
  "batteryCurrent": 0.42,
  "batteryPercentage": 67.2,
  "latitude": 12.9716,
  "longitude": 77.5946,
  "gpsAltitude": 543.1,
  "gpsSatellites": 10,
  "accelerationX": 0.12, "accelerationY": -0.08, "accelerationZ": 9.81,
  "gyroX": 1.2, "gyroY": -0.9, "gyroZ": 4.1,
  "roll": 12.4, "pitch": -4.2, "yaw": 182.3,
  "ppm": 412,
  "ppmChannels": [
    { "id": "mq135", "name": "MQ-135", "value": 412, "unit": "ppm" },
    { "id": "pm25", "name": "PM2.5", "value": 12, "unit": "µg/m³" }
  ],
  "windDirection": 225,
  "windSpeed": 3.4,
  "rssi": -61,
  "state": "ASCENT"
}
```

Accepted shorthands (case-insensitive parent keys `telemetry`/`data`/`payload` are unwrapped):
`alt, vspeed, temp, pres, rh, vbat, curr, batt_pct, lat, lon, lng, gps_alt, sats, ax/ay/az, gx/gy/gz,
wind_dir, wind_mps, pkt, seq, t, mst, phase`. States: `STANDBY ARMED LAUNCH ASCENT APOGEE DESCENT
PAYLOAD LANDED RECOVERY SIMULATION LINK_LOST` (aliases such as `FLYING`, `CHUTE`, `TOUCHDOWN`, `IDLE`
are mapped).

Optional air-quality channels may also arrive flat: `co2, co, nh3, ch4, voc, pm1, pm25, pm10, mq2…mq9,
mq135, ppm1…ppm4`.

### Hosting reality check

This is a static Vite application. It **connects out** to a WebSocket; it cannot **host** one.

- Serving the dashboard over `https` means the browser blocks `ws://` (mixed content). Use `wss://`, serve the
  dashboard over plain `http` on the local network, or tunnel the bridge with TLS.
- Web Serial requires a secure context (`https` or `localhost`) — it is not available on plain `http://<LAN-IP>`.
- WebSocket bind addresses, radio drivers and serial permissions are ground-station-side concerns; the browser
  cannot open a raw serial device without Web Serial.

---

## 5. Black box — recorded flight playback

**Black Box → CHOOSE FILE** (or drag & drop). Accepted:

- **CSV** — the station's own export, or a flight-computer log. Header aliases are normalised. Time comes from
  `mission_time`, or from `timestamp`/`time`/`ts` in epoch, `T+12.5`, `+12.5s`, `mm:ss` or `hh:mm:ss` form; if
  there is no `state`, phases are inferred from altitude/velocity (clearly derived, never claimed as measured
  phases). A file with no recognisable time column imports with an explicit warning and will not animate.
- **JSON** — array of packets, `{ "packets": [...] }`, `{ "telemetry": [...] }`, or JSON Lines.
- **Replay current buffer** — demonstrates playback from the in-memory session buffer (labelled as such).
- **Flight Footage** — drop the camera clip (MP4 / WebM / MOV) beside the telemetry file. It is seeked from the
  mission clock, plays at the transport speed, and pauses/scrubs with the replay. `OFFSET` aligns clip second 0
  with `T+00:00:00` (positive when the camera started before launch). The offset lives in the engine, so it is
  shared by Mission Control, Presentation mode and the Black Box tab, and survives tab switches. If the clip does
  not cover the current playhead the panel says so instead of showing an unrelated frame.

Transport: play/pause, restart, stop (returns to live), scrub slider with phase markers, 0.25×–50× speed,
jump-to-seconds, jump-to-phase buttons, and a persistent transport bar on every tab.

Synchronised on playback: every number, all graphs (progressive reveal), ground track, flight phase and
timeline, 3D attitude, sensor health, event log and camera overlay. Screens that are not flight data keep their
normal role: Prediction shows the logged track against the saved flight-plan forecast (labelled as such),
Flight Plan and System stay configuration screens, and Serial Monitor logs the import. Stopping restores the
previous live/simulation state.

Mission summary after (or during) playback: apogee + time, duration, max climb/descent, ground range, sample
rate, packet count, temperature/pressure ranges, minimum battery, GNSS lock %, mean RSSI, max wind, and the
derived descent wind.

A recording up to the live history ceiling (100,000 packets) re-imports whole.

CSV headers written by this station (older files without the last columns still import):

```
timestamp,mission_time,packet_id,altitude,vertical_velocity,temperature,pressure,
battery_voltage,battery_current,battery_percentage,latitude,longitude,gps_altitude,
gps_satellites,acceleration_x,acceleration_y,acceleration_z,gyro_x,gyro_y,gyro_z,
roll,pitch,yaw,rssi,state,humidity,ppm,wind_speed,wind_direction
```

---

## 6. Air-quality sensors, wind, and derived wind

**One section, any air-quality sensor.** The PPM tab accepts particulates (PM1 / PM2.5 / PM10 in µg/m³), the
MQ family (MQ-2 … MQ-9, MQ-135), CO₂/CO/NH₃/CH₄/VOC, and any channel id you invent. Send them as a flat named
field, an object, an array, or the `ppm1…ppm4` slots:

```json
{"pm25": 18.4}
{"ppm": {"mq2": 380, "mq135": 412}}
{"ppmChannels": [{"id":"pm25","name":"PM2.5","value":18.4,"unit":"µg/m³"},{"id":"mq7","name":"MQ-7","value":22,"unit":"ppm"}]}
```

Each channel gets its own name, unit, history, min/max/average, sample count and last update. A PM sensor and
an MQ sensor run at the same time; the System tab lists whichever is actually reporting.

**Calibration is per channel, identity by default.** `displayed = raw × slope + offset`. The global slope/offset
in Sensor Config applies only to a packet's plain `ppm` number; named channels are calibrated individually and
start at ×1 +0. A gas slope therefore never rescales a particulate reading in µg/m³. PM sensors report their
native mass concentration, and MQ sensors are non-linear (Rs/R0 → ppm is a power law), so a linear slope is a
local trim around the point you calibrated. CSV export always keeps the raw measured values.

**Concentration by altitude.** The PPM tab has three views: **LIVE**, **ALT PROFILE** and **3D CLOUD**.
The profile bins samples into ten equal bands between the pad and apogee (barometric AGL), reports
`n / mean / median / min / max / σ` separately for ascent and descent, and colours the flight track by
concentration. The 3D view places every sample at east / north / altitude on a fixed isometric projection
with labelled axes; clicking a point shows its altitude, reading and position. Nothing is interpolated — a
region the vehicle never flew through stays empty, and a band with few samples shows a low `n` rather than a
smooth curve. Sensor response lag, humidity cross-sensitivity and one-flight-line representativeness still
apply: the views show measured structure, not a mapped volume.

**Wind** — detection is capability-based:

| Reported fields | UI |
| --- | --- |
| `windDirection` only | Compass, cardinal, direction history, wind rose, direction statistics. No speed anywhere |
| `windDirection` + `windSpeed` | Adds speed history, mean/max speed, gust ratio, speed-coloured rose |
| neither | Explicit "no wind sensor detected" panel with the expected fields |

Direction is meteorological (the bearing the wind comes **from**). The circular mean is computed with vector
averaging, not an arithmetic average of degrees.

**Derived wind — descent drift.** Independent of any vane, the station fits the GPS descent fixes
(≥4 satellites, first 5 s after apogee skipped) with least squares and reports the depth-averaged wind under
the canopy: speed, the bearing it comes from, the bearing the vehicle drifted toward, total drift distance,
descent duration and the number of fixes used. It requires at least 10 fixes over 8 s, is labelled **derived —
not measured** everywhere it appears, and exports on its own as a small CSV. It is not surface wind and is
never merged into the measured anemometer figures.

---

## 7. Performance and capacity

| Property | Value |
| --- | --- |
| Live history | 100,000 packets, trimmed to 90,000 in one copy (no per-packet copying) |
| Flight time held | 8.3 min at 200 Hz, 16.7 min at 100 Hz, 33 min at 50 Hz, 2.8 h at 10 Hz |
| Full-buffer fold | ~17 ms at 100k, paced to 1 Hz above 50k packets |
| Descent-wind fit | ≤2,000 evenly spaced fixes, ~6 ms at 100k |
| Memory | ~45 MB at a full buffer (≈440 bytes/packet on V8) |
| Charts | stride-sampled to ≤700 points; ground track ≤4,000 fixes; packet table newest 500 |
| Recording import | up to 100,000 packets, parsed then replayed |

Ingestion is O(1) per packet; playback slices the recording at the playhead and graph windows filter by
mission time. The ceiling and trim chunk live in [`src/gcs/packetBuffer.ts`](src/gcs/packetBuffer.ts) if a
different flight length or link rate is needed; keep the chunk at about a tenth of the ceiling.

**Target display:** 1920×1080 primary, 1440-wide laptops supported, mobile usable with a scrolling tab bar.
Presentation mode is tuned for a projector at 1080p.

---

## 8. Verification

```bash
node scripts/verify-telemetry.mjs   # 19 assertions
npm run build                       # tsc -b && vite build
```

The harness bundles the real parser and recording modules with esbuild and asserts canonical frames,
ESP32 shorthand, nested envelopes, `key=value` lines, rejection of invalid frames, optional
humidity/air-quality/wind channel capture (including camelCase JSON keys), mission-time derivation,
CSV/JSON/JSONL import, phase inference, summary statistics, and a **live WebSocket round-trip through
`bridge/ws-bridge.mjs`** parsed with the dashboard's own parser.

**Limits of this verification:** no physical CanSat, radio modem or serial adapter is part of this
repository's test environment, so real-hardware timing, RF loss behaviour and camera stream compatibility are
not covered. The wire contract, parser, import formats and bridge transport are. Camera URLs must be reachable
from the browser (CORS is not required for `<img>`/`<video>`, but the host must be reachable).

---

## 9. Architecture

```
src/
  types/telemetry.ts        TelemetryPacket (incl. optional humidity/air-quality/wind), settings, CSV headers
  gcs/
    useTelemetryEngine.ts   single engine: physics sim, WebSocket, Web Serial, playback, alerts, health
    telemetryParse.ts       tolerant frame parser shared by every ingest path
    packetBuffer.ts         100k bulk-trimmed live buffer
    derivedWind.ts          descent-drift wind estimate (derived, never measured)
    altitudeProfile.ts      concentration by altitude band
    AirQualityProfile.tsx   altitude profile, coloured track, fixed-axis 3D cloud
    playback.ts             CSV/JSON/JSONL import, phase inference, mission summary
    simulation.ts           analytic fallback flight profile
    physicsEngine.ts        drag/atmosphere/drogue model + prediction
    components.tsx          panels, stats, meters, sparklines, phase timeline, zoomable charts
    graphConfigs.ts         every chart definition (shared by overview + graph tab)
    CameraPanel.tsx         MJPEG / image / video / synced local clip
    GroundTrack.tsx         GPS projection with altitude-coloured path
    PlaybackBar.tsx         global transport
    PresentationView.tsx    projector mode
    tabs/*                  one module per tab
  pages/Gcs.tsx             station shell, navigation, transport, ribbons
bridge/ws-bridge.mjs        dependency-free stdin → WebSocket bridge (+ /health)
scripts/verify-telemetry.mjs
```

---

## 10. Status

Version 1.0 is feature-complete for single- and two-stage flights, with headroom for a third stage at typical
radio rates: live and simulated telemetry, hardware links, recorded playback, air-quality profiling, derived
wind, prediction, presentation mode and CSV export all ship in this build. The public GitHub Pages copy and the
Freebuff test deployment run the same code.
