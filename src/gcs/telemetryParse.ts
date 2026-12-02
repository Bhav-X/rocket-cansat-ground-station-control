/**
 * Telemetry parsing / normalisation.
 *
 * One tolerant parser is shared by every ingest path:
 *   • WebSocket bridge (JSON objects or JSON strings)
 *   • Web Serial ground-station radio (JSON lines, key=value lines)
 *   • Recorded flight files (via playback.ts)
 *
 * It accepts the canonical schema documented in the README, but also common
 * shorthands emitted by Arduino/ESP32 ground stations (alt, vbat, lat, sats,
 * ax/ay/az, wind_dir, co2 …). Unknown fields are ignored, never invented.
 */
import type { MissionState, PpmChannel, TelemetryPacket, DataSource } from "@/types/telemetry";

const STATES = new Set<MissionState>([
  "STANDBY",
  "ARMED",
  "LAUNCH",
  "ASCENT",
  "APOGEE",
  "DESCENT",
  "PAYLOAD",
  "LANDED",
  "RECOVERY",
  "SIMULATION",
  "LINK_LOST",
]);

export function isMissionState(v: unknown): v is MissionState {
  return typeof v === "string" && STATES.has(v.trim().toUpperCase() as MissionState);
}

export function normaliseState(v: unknown): MissionState | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (STATES.has(s as MissionState)) return s as MissionState;
  if (s === "FLIGHT" || s === "FLYING") return "ASCENT";
  if (s === "DROGUE" || s === "MAIN" || s === "CHUTE") return "DESCENT";
  if (s === "TOUCHDOWN" || s === "LANDING") return "LANDED";
  if (s === "IDLE" || s === "READY") return "STANDBY";
  return null;
}

type Rec = Record<string, unknown>;

function isRec(v: unknown): v is Rec {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Unwrap common envelopes: {telemetry:{…}}, {data:{…}}, {payload:{…}}. */
function unwrap(raw: unknown): Rec | null {
  if (!isRec(raw)) return null;
  for (const key of ["telemetry", "data", "payload", "packet", "frame", "tlm"]) {
    const child = raw[key];
    if (isRec(child)) return child;
  }
  return raw;
}

function num(src: Rec, keys: string[]): number | undefined {
  for (const k of keys) {
    const v = src[k];
    if (v === null || v === undefined || v === "") continue;
    const n = typeof v === "number" ? v : Number(String(v).trim());
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function str(src: Rec, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = src[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function has(src: Rec, keys: string[]): boolean {
  return keys.some((k) => src[k] !== undefined && src[k] !== null && src[k] !== "");
}

const PPM_NAMED: Array<{ keys: string[]; name: string; unit: string }> = [
  { keys: ["co2"], name: "CO₂", unit: "ppm" },
  { keys: ["co"], name: "CO", unit: "ppm" },
  { keys: ["nh3"], name: "NH₃", unit: "ppm" },
  { keys: ["ch4"], name: "CH₄", unit: "ppm" },
  { keys: ["voc", "tvoc"], name: "VOC", unit: "ppb" },
  { keys: ["pm1"], name: "PM1", unit: "µg/m³" },
  { keys: ["pm25", "pm2_5"], name: "PM2.5", unit: "µg/m³" },
  { keys: ["pm10"], name: "PM10", unit: "µg/m³" },
  // MQ-family gas sensors. The numeric response is the published ppm estimate;
  // the sensor is never assumed to be calibrated — that is per-channel config.
  { keys: ["mq2"], name: "MQ-2 smoke / LPG", unit: "ppm" },
  { keys: ["mq3"], name: "MQ-3 alcohol", unit: "ppm" },
  { keys: ["mq4"], name: "MQ-4 methane", unit: "ppm" },
  { keys: ["mq5"], name: "MQ-5 LPG / natural gas", unit: "ppm" },
  { keys: ["mq6"], name: "MQ-6 LPG / butane", unit: "ppm" },
  { keys: ["mq7"], name: "MQ-7 carbon monoxide", unit: "ppm" },
  { keys: ["mq8"], name: "MQ-8 hydrogen", unit: "ppm" },
  { keys: ["mq9"], name: "MQ-9 CO / flammable", unit: "ppm" },
  { keys: ["mq135"], name: "MQ-135 air quality", unit: "ppm" },
];

function parseChannels(src: Rec): PpmChannel[] | undefined {
  const out: PpmChannel[] = [];
  const rawPpm = src["ppm"];

  // ppm: [{id,name,value,unit}, …]
  if (Array.isArray(rawPpm)) {
    rawPpm.forEach((entry, i) => {
      if (isRec(entry)) {
        const value = num(entry, ["value", "ppm", "reading", "val"]);
        if (value !== undefined) {
          out.push({
            id: str(entry, ["id", "sensor", "key"]) ?? `ppm${i + 1}`,
            name: str(entry, ["name", "gas", "label"]) ?? `PPM ${i + 1}`,
            value,
            unit: str(entry, ["unit", "units"]) ?? "ppm",
          });
        }
      } else {
        const v = Number(entry);
        if (Number.isFinite(v)) out.push({ id: `ppm${i + 1}`, name: `PPM ${i + 1}`, value: v, unit: "ppm" });
      }
    });
  }

  // ppm: {mq135: 412, mq7: 18}
  if (isRec(rawPpm)) {
    for (const [id, value] of Object.entries(rawPpm)) {
      const v = typeof value === "number" ? value : Number(value);
      if (Number.isFinite(v)) out.push({ id, name: id.toUpperCase(), value: v, unit: "ppm" });
    }
  }

  // sensors: {…} / ppm_channels: [{…}]
  const list = src["ppmChannels"] ?? src["ppm_channels"] ?? src["gas"];
  if (Array.isArray(list)) {
    list.forEach((entry, i) => {
      if (!isRec(entry)) return;
      const value = num(entry, ["value", "ppm", "reading"]);
      if (value === undefined) return;
      out.push({
        id: str(entry, ["id", "sensor", "key"]) ?? `ppm${i + 1}`,
        name: str(entry, ["name", "gas", "label"]) ?? `PPM ${i + 1}`,
        value,
        unit: str(entry, ["unit", "units"]) ?? "ppm",
      });
    });
  }

  // Flat named channels: co2 / co / nh3 / pm25 …
  for (const c of PPM_NAMED) {
    const v = num(src, c.keys);
    if (v !== undefined) out.push({ id: c.keys[0], name: c.name, value: v, unit: c.unit });
  }

  // ppm1 / ppm_2 / sensor1 …
  for (let i = 1; i <= 4; i++) {
    const v = num(src, [`ppm${i}`, `ppm_${i}`, `sensor${i}`, `sensor_${i}`]);
    if (v !== undefined) out.push({ id: `ppm${i}`, name: `PPM ${i}`, value: v, unit: "ppm" });
  }

  // De-duplicate by id (later wins)
  const map = new Map<string, PpmChannel>();
  for (const c of out) map.set(c.id, c);
  return map.size ? [...map.values()] : undefined;
}

/**
 * Parse `key=value,key:value` lines produced by simple serial ground stations.
 * Returns an object, or null when the line is not key/value telemetry.
 */
export function parseKeyValueLine(line: string): Rec | null {
  const parts = line.split(/[,;&|\t]+|\s{2,}/).map((p) => p.trim()).filter(Boolean);
  const out: Rec = {};
  let matched = 0;
  for (const part of parts) {
    const m = part.match(/^([A-Za-z_][\w .\-/()]*?)\s*[:=]\s*(-?\d+(?:\.\d+)?(?:e[-+]?\d+)?|[A-Za-z_]+)$/i);
    if (!m) continue;
    const key = m[1].trim().replace(/[\s.\-/()]+/g, "_").toLowerCase();
    const rawVal = m[2];
    const n = Number(rawVal);
    out[key] = Number.isFinite(n) ? n : rawVal;
    matched++;
  }
  return matched >= 2 ? out : null;
}

export interface ParseOptions {
  /** Fallback packet id when the frame omits one. */
  packetId?: number;
  /** Provenance to stamp on the packet. Defaults to LIVE. */
  source?: DataSource;
  /** Epoch ms used when the frame has no timestamp. */
  now?: number;
  /** Mission time fallback (seconds since T0). */
  missionTime?: number;
  /** T0 epoch (ms) used to derive mission time from a timestamp. */
  t0?: number;
}

export interface ParseResult {
  packet: TelemetryPacket | null;
  warnings: string[];
  reason?: string;
  /** True when the frame carried an explicit mission time. */
  hasMissionTime: boolean;
}

/**
 * Normalise one frame into a TelemetryPacket.
 * A frame is rejected only when it contains no recognisable measurement.
 */
export function parseLivePacket(raw: unknown, opts: ParseOptions = {}): ParseResult {
  const warnings: string[] = [];
  const now = opts.now ?? Date.now();
  const source = opts.source ?? "LIVE";

  let body: unknown = raw;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text) return { packet: null, warnings, reason: "empty frame", hasMissionTime: false };
    try {
      body = JSON.parse(text);
    } catch {
      const kv = parseKeyValueLine(text);
      if (!kv) return { packet: null, warnings, reason: "not JSON or key=value telemetry", hasMissionTime: false };
      body = kv;
      warnings.push("parsed key=value line");
    }
  }

  const src = unwrap(body);
  if (!src) return { packet: null, warnings, reason: "frame is not an object", hasMissionTime: false };

  const altitude = num(src, ["altitude", "alt", "alt_m", "baro_alt", "height"]);
  const verticalVelocity = num(src, ["verticalVelocity", "vertical_velocity", "vz", "vspeed", "vel", "velocity"]);
  const temperature = num(src, ["temperature", "temp", "temp_c", "t_c"]);
  const pressure = num(src, ["pressure", "pres", "baro", "pressure_kpa", "press"]);
  const latitude = num(src, ["latitude", "lat"]);
  const longitude = num(src, ["longitude", "lon", "lng", "long"]);
  const humidity = num(src, ["humidity", "rh", "hum", "humidity_pct", "rh_pct"]);

  if (
    altitude === undefined &&
    verticalVelocity === undefined &&
    temperature === undefined &&
    pressure === undefined &&
    latitude === undefined &&
    longitude === undefined
  ) {
    return { packet: null, warnings, reason: "no recognised telemetry fields", hasMissionTime: false };
  }

  let timestamp = opts.now ?? now;
  const rawTs = src["timestamp"] ?? src["time"] ?? src["ts"] ?? src["epoch"];
  if (typeof rawTs === "number" && Number.isFinite(rawTs)) {
    timestamp = rawTs < 1e11 ? Math.round(rawTs * 1000) : Math.round(rawTs);
  } else if (typeof rawTs === "string") {
    const asNum = Number(rawTs);
    if (Number.isFinite(asNum)) timestamp = asNum < 1e11 ? Math.round(asNum * 1000) : Math.round(asNum);
    else {
      const parsed = Date.parse(rawTs);
      if (Number.isFinite(parsed)) timestamp = parsed;
    }
  }
  if (timestamp < 1e11) timestamp *= 1000;

  const explicitMissionTime = num(src, ["missionTime", "mission_time", "mst", "t", "elapsed", "flight_time"]);
  const missionTime =
    explicitMissionTime !== undefined
      ? explicitMissionTime
      : opts.t0 !== undefined
        ? Math.max(0, (timestamp - opts.t0) / 1000)
        : (opts.missionTime ?? 0);

  const stateRaw = src["state"] ?? src["phase"] ?? src["flight_state"] ?? src["mode"];
  const state = normaliseState(stateRaw);
  if (!state) warnings.push("state missing or unrecognised — held at STANDBY");

  const packetId =
    num(src, ["packetId", "packet_id", "pkt", "id", "seq", "sequence", "counter"]) ?? opts.packetId ?? 0;

  const channels = parseChannels(src);
  const flatPpm = num(src, ["ppm", "ppm_value", "concentration"]);
  const primaryPpm = flatPpm ?? channels?.[0]?.value;

  const windSpeed = num(src, ["windSpeed", "wind_speed", "ws", "wind_mps", "anemometer"]);
  const windDirection = num(src, [
    "windDirection",
    "wind_direction",
    "wind_dir",
    "wind_heading",
    "wind_bearing",
    "wd",
    "vane",
  ]);

  if (has(src, ["humidity", "rh", "hum"]) && humidity === undefined) warnings.push("humidity not numeric");

  const packet: TelemetryPacket = {
    timestamp,
    packetId,
    missionTime: Math.round(missionTime * 1000) / 1000,
    dataSource: source,
    altitude: altitude ?? 0,
    verticalVelocity: verticalVelocity ?? 0,
    temperature: temperature ?? 0,
    pressure: pressure ?? 0,
    humidity: humidity,
    batteryVoltage: num(src, ["batteryVoltage", "battery_voltage", "vbat", "voltage", "volt", "batt"]) ?? 0,
    batteryCurrent: num(src, ["batteryCurrent", "battery_current", "current", "curr", "amps"]) ?? 0,
    batteryPercentage: num(src, ["batteryPercentage", "battery_percentage", "battery_pct", "batt_pct", "soc"]) ?? 0,
    latitude: latitude ?? 0,
    longitude: longitude ?? 0,
    gpsAltitude: num(src, ["gpsAltitude", "gps_altitude", "gps_alt", "gnss_alt", "alt_gps"]) ?? altitude ?? 0,
    gpsSatellites: num(src, ["gpsSatellites", "gps_satellites", "sats", "satellites", "num_sats"]) ?? 0,
    accelerationX: num(src, ["accelerationX", "acceleration_x", "accel_x", "ax"]) ?? 0,
    accelerationY: num(src, ["accelerationY", "acceleration_y", "accel_y", "ay"]) ?? 0,
    accelerationZ: num(src, ["accelerationZ", "acceleration_z", "accel_z", "az"]) ?? 0,
    gyroX: num(src, ["gyroX", "gyro_x", "gx"]) ?? 0,
    gyroY: num(src, ["gyroY", "gyro_y", "gy"]) ?? 0,
    gyroZ: num(src, ["gyroZ", "gyro_z", "gz"]) ?? 0,
    roll: num(src, ["roll", "roll_deg"]) ?? 0,
    pitch: num(src, ["pitch", "pitch_deg"]) ?? 0,
    yaw: num(src, ["yaw", "yaw_deg"]) ?? 0,
    ppm: primaryPpm,
    ppmChannels: channels,
    windSpeed,
    windDirection,
    rssi: num(src, ["rssi", "signal", "rssi_dbm", "dbm"]) ?? 0,
    packetLoss: num(src, ["packetLoss", "packet_loss", "loss"]),
    state: state ?? "STANDBY",
  };

  if (!altitude) warnings.push("no altitude field");
  if (!state) warnings.push("no phase field");

  return { packet, warnings, hasMissionTime: explicitMissionTime !== undefined };
}

/** Cardinal direction from degrees. */
export function cardinal(deg: number): string {
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const i = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return dirs[i];
}

/** Useful when a recording has no phase column: derive a phase from altitude/velocity. */
export function inferState(
  altitude: number,
  verticalVelocity: number,
  missionTime: number,
  apogeeAltitude: number,
  apogeeTime: number,
  groundAltitude: number,
): MissionState {
  const agl = altitude - groundAltitude;
  const atApogee = Math.abs(altitude - apogeeAltitude) < Math.max(3, apogeeAltitude * 0.015);
  if (agl > 8) {
    if (atApogee && Math.abs(verticalVelocity) < 3) return "APOGEE";
    if (verticalVelocity > 0.4) return missionTime < 8 ? "LAUNCH" : "ASCENT";
    if (verticalVelocity < -0.4) return "DESCENT";
    return missionTime > apogeeTime ? "DESCENT" : "ASCENT";
  }
  if (missionTime > apogeeTime + 1) return "LANDED";
  if (missionTime < 4) return "STANDBY";
  return missionTime < 9 ? "ARMED" : "STANDBY";
}

/** Parse a CSV / JSON recording string into rows (used by playback + tests). */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
