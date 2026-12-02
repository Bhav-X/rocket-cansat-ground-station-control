/**
 * Recorded flight (black box) import.
 *
 * Supported inputs:
 *   • CSV exported by this GCS (CSV_HEADERS) or by common flight computers.
 *   • JSON array of packets, {packets:[…]} or {telemetry:[…]}.
 *   • JSON Lines (.jsonl) — one packet per line.
 *
 * Everything is normalised through the same parser as live telemetry so a
 * replayed flight flows through exactly the same dashboard components.
 */
import type { MissionSummary, MissionState, TelemetryPacket } from "@/types/telemetry";
import { inferState, normaliseState, parseLivePacket, splitCsvLine } from "./telemetryParse";
import { estimateDescentWind } from "./derivedWind";
import { PACKET_BUFFER_CAPACITY } from "./packetBuffer";

export interface Recording {
  name: string;
  format: "CSV" | "JSON" | "JSONL";
  packets: TelemetryPacket[];
  summary: MissionSummary;
  warnings: string[];
}

export class RecordingError extends Error {}

// A recording is played back through the same history ceiling as live data, so
// an exported 100k flight re-imports whole instead of being cut in half.
const MAX_PACKETS = PACKET_BUFFER_CAPACITY;

/** Normalised header → canonical field name. */
const HEADER_MAP: Record<string, string> = {
  timestamp: "timestamp",
  time: "timestamp",
  ts: "timestamp",
  datetime: "timestamp",
  mission_time: "missionTime",
  missiontime: "missionTime",
  mst: "missionTime",
  mission_time_s: "missionTime",
  packet_id: "packetId",
  packetid: "packetId",
  pkt: "packetId",
  altitude: "altitude",
  alt: "altitude",
  altitude_m: "altitude",
  baro_alt: "altitude",
  vertical_velocity: "verticalVelocity",
  verticalvelocity: "verticalVelocity",
  vspeed: "verticalVelocity",
  velocity: "verticalVelocity",
  vel: "verticalVelocity",
  temperature: "temperature",
  temp: "temperature",
  pressure: "pressure",
  pres: "pressure",
  humidity: "humidity",
  rh: "humidity",
  battery_voltage: "batteryVoltage",
  vbat: "batteryVoltage",
  voltage: "batteryVoltage",
  battery_current: "batteryCurrent",
  current: "batteryCurrent",
  battery_percentage: "batteryPercentage",
  batt_pct: "batteryPercentage",
  latitude: "latitude",
  lat: "latitude",
  longitude: "longitude",
  lon: "longitude",
  lng: "longitude",
  gps_altitude: "gpsAltitude",
  gps_alt: "gpsAltitude",
  gps_satellites: "gpsSatellites",
  sats: "gpsSatellites",
  satellites: "gpsSatellites",
  acceleration_x: "accelerationX",
  accel_x: "accelerationX",
  ax: "accelerationX",
  acceleration_y: "accelerationY",
  accel_y: "accelerationY",
  ay: "accelerationY",
  acceleration_z: "accelerationZ",
  accel_z: "accelerationZ",
  az: "accelerationZ",
  gyro_x: "gyroX",
  gx: "gyroX",
  gyro_y: "gyroY",
  gy: "gyroY",
  gyro_z: "gyroZ",
  gz: "gyroZ",
  roll: "roll",
  pitch: "pitch",
  yaw: "yaw",
  rssi: "rssi",
  signal: "rssi",
  state: "state",
  phase: "state",
  ppm: "ppm",
  ppm_value: "ppm",
  co2: "co2",
  wind_speed: "windSpeed",
  wind_direction: "windDirection",
  wind_dir: "windDirection",
};

// Canonical packet keys keep their camelCase. Lower-casing everything first
// would turn windDirection into "winddirection" and the parser would silently
// drop the channel on JSON recordings, so exact names win over alias matching.
const CANONICAL_KEYS = [
  "timestamp", "missionTime", "packetId", "altitude", "verticalVelocity",
  "accelerationX", "accelerationY", "accelerationZ", "gyroX", "gyroY", "gyroZ",
  "roll", "pitch", "yaw", "temperature", "pressure", "humidity",
  "batteryVoltage", "batteryCurrent", "batteryPercentage",
  "latitude", "longitude", "gpsAltitude", "gpsSatellites",
  "ppm", "ppmChannels", "windSpeed", "windDirection", "rssi", "state",
] as const;
const CANONICAL_BY_LOWER = new Map<string, string>(CANONICAL_KEYS.map((k) => [k.toLowerCase(), k]));

function canonicalHeader(h: string): string {
  const raw = h.trim();
  const direct = CANONICAL_BY_LOWER.get(raw.toLowerCase());
  if (direct) return direct;
  const key = raw.toLowerCase().replace(/[°()/\s]+/g, "_").replace(/^_+|_+$/g, "");
  return HEADER_MAP[key] ?? key;
}

function normaliseRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const canon = canonicalHeader(k);
    if (v === "" || v === null || v === undefined) continue;
    out[canon] = v;
  }
  return out;
}

/**
 * Time value → seconds.
 * Accepts plain seconds, `T+12.5`, `+12.5s`, `mm:ss(.sss)`, `hh:mm:ss(.sss)`
 * and ISO timestamps (returned as epoch seconds). Mission-time columns in
 * flight-computer logs are commonly one of these formats.
 */
function clockToSeconds(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string") return undefined;
  let s = v.trim();
  if (!s) return undefined;
  s = s.replace(/^T\s*\+?/i, "").replace(/^\+/, "").replace(/\s*s$/i, "");
  const plain = Number(s);
  if (Number.isFinite(plain)) return plain;
  const hms = /^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(s);
  if (hms) return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
  const ms = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(s);
  if (ms) return Number(ms[1]) * 60 + Number(ms[2]);
  const parsed = Date.parse(v);
  if (Number.isFinite(parsed)) return parsed / 1000;
  return undefined;
}

/** Epoch threshold: values above this are absolute dates, not flight seconds. */
const EPOCH_MIN_SECONDS = 1e8;

/** Row-derived timing: relative mission seconds or an absolute epoch. */
function rowTimeOf(row: Record<string, unknown>): { relative?: number; epochMs?: number } {
  const mission = clockToSeconds(row["missionTime"]);
  if (mission !== undefined) return { relative: mission };
  const ts = row["timestamp"] ?? row["time"] ?? row["ts"];
  const seconds = clockToSeconds(ts);
  if (seconds === undefined) return {};
  if (seconds > EPOCH_MIN_SECONDS) return { epochMs: seconds > 1e11 ? seconds : seconds * 1000 };
  return { relative: seconds };
}

function toPacketsFromRows(rows: Array<Record<string, unknown>>, format: Recording["format"]): { packets: TelemetryPacket[]; warnings: string[] } {
  const warnings: string[] = [];
  const packets: TelemetryPacket[] = [];
  let rejected = 0;

  // Ground reference: first plausible altitude, used for phase inference.
  const firstAlt = rows
    .map((r) => Number(r["altitude"] ?? r["gpsAltitude"] ?? NaN))
    .find((v) => Number.isFinite(v));

  // First pass: parse rows, derive mission time from timestamps if needed.
  const parsed: Array<{
    raw: ReturnType<typeof parseLivePacket>;
    missionTime?: number;
    epochMs?: number;
    explicitState: MissionState | null;
  }> = [];
  let timedRows = 0;
  for (const row of rows) {
    const res = parseLivePacket(row, { source: "RECORDED" });
    if (!res.packet) {
      rejected++;
      continue;
    }
    const rowTime = rowTimeOf(row);
    if (res.hasMissionTime || rowTime.relative !== undefined || rowTime.epochMs !== undefined) timedRows++;
    parsed.push({
      raw: res,
      missionTime: res.hasMissionTime ? res.packet.missionTime : rowTime.relative,
      epochMs: rowTime.epochMs,
      explicitState: normaliseState(row["state"] ?? row["phase"] ?? null),
    });
  }

  if (parsed.length === 0) throw new RecordingError("No telemetry rows could be parsed from this file.");

  // Compute mission time second pass (needs the first absolute timestamp).
  const firstEpoch = parsed.map((p) => p.epochMs).find((v) => v !== undefined);
  const times: number[] = parsed.map((p) => {
    if (p.missionTime !== undefined) return p.missionTime;
    if (p.epochMs !== undefined && firstEpoch !== undefined) return Math.max(0, (p.epochMs - firstEpoch) / 1000);
    return 0;
  });

  // Sort by mission time to guarantee a monotonic timeline.
  const order = times.map((t, i) => ({ t, i })).sort((a, b) => a.t - b.t);
  const sortedTimes = order.map((o) => o.t);
  const sortedParsed = order.map((o) => parsed[o.i]);

  const baseTime = sortedTimes[0] ?? 0;
  const offsets = sortedTimes.map((t) => t - baseTime);
  // Relative-only logs have no UTC: stamping them with the import time would
  // present the wall clock of the upload as the flight's UTC time.
  const hasAbsoluteTime = sortedParsed.some((p) => p.epochMs !== undefined);

  const groundAlt = Number.isFinite(firstAlt!) ? (firstAlt as number) : 0;
  const apogeeAltitude = Math.max(...sortedParsed.map((p) => p.raw.packet!.altitude));
  const apogeeIndex = sortedParsed.findIndex((p) => p.raw.packet!.altitude === apogeeAltitude);
  const apogeeTime = offsets[Math.max(0, apogeeIndex)] ?? 0;

  sortedParsed.forEach((p, i) => {
    const pkt = p.raw.packet!;
    const missionTime = Math.round(offsets[i] * 1000) / 1000;
    const state: MissionState =
      p.explicitState ?? inferState(pkt.altitude, pkt.verticalVelocity, missionTime, apogeeAltitude, apogeeTime, groundAlt);
    packets.push({
      ...pkt,
      timestamp: hasAbsoluteTime ? pkt.timestamp : 0,
      packetId: pkt.packetId || i + 1,
      missionTime,
      state,
      dataSource: "RECORDED",
    });
  });

  if (rejected > 0) warnings.push(`${rejected} row(s) skipped — no recognised telemetry fields.`);
  if (packets.length > MAX_PACKETS) {
    warnings.push(`Recording truncated to the first ${MAX_PACKETS.toLocaleString()} packets.`);
    packets.length = MAX_PACKETS;
  }
  if (format === "CSV" && timedRows === 0 && rows.length > 0) {
    warnings.push(
      "No time column recognised — every packet shares one mission time, so playback cannot animate. Add a timestamp, time or mission_time column.",
    );
  }
  return { packets, warnings };
}

export function parseCsv(text: string): { packets: TelemetryPacket[]; warnings: string[] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new RecordingError("CSV needs a header row and at least one data row.");
  const header = splitCsvLine(lines[0]).map((h) => h.trim());
  const keys = header.map((h) => canonicalHeader(h));
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const row: Record<string, unknown> = {};
    keys.forEach((key, idx) => {
      if (!key) return;
      const value = cells[idx];
      if (value === undefined || value.trim() === "") return;
      row[key] = value.trim();
    });
    if (Object.keys(row).length > 0) rows.push(row);
  }
  return toPacketsFromRows(rows, "CSV");
}

export function parseJsonRecording(text: string): { packets: TelemetryPacket[]; format: Recording["format"]; warnings: string[] } {
  const trimmed = text.trim();
  const warnings: string[] = [];

  // JSON Lines support
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) {
    throw new RecordingError("File is neither JSON nor CSV.");
  }

  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    // Try JSON Lines
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
    const rows: Array<Record<string, unknown>> = [];
    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        if (obj && typeof obj === "object") rows.push(obj as Record<string, unknown>);
      } catch {
        /* skip malformed line */
      }
    }
    if (rows.length === 0) throw new RecordingError("Invalid JSON recording.");
    warnings.push("Parsed as JSON Lines.");
    const { packets, warnings: w } = toPacketsFromRows(rows.map(normaliseRow), "JSONL");
    return { packets, format: "JSONL", warnings: [...warnings, ...w] };
  }

  let rows: Array<Record<string, unknown>> = [];
  if (Array.isArray(data)) rows = data as Array<Record<string, unknown>>;
  else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    const candidate = obj["packets"] ?? obj["telemetry"] ?? obj["data"] ?? obj["rows"] ?? obj["log"];
    if (Array.isArray(candidate)) rows = candidate as Array<Record<string, unknown>>;
    else if (obj["packets"] === undefined && obj["telemetry"] === undefined) rows = [obj];
  }

  if (rows.length === 0) throw new RecordingError("JSON file contains no telemetry array.");

  const normalised = rows.map((r) => normaliseRow(r));
  const { packets, warnings: w } = toPacketsFromRows(normalised, "JSON");
  return { packets, format: "JSON", warnings: [...warnings, ...w] };
}

export function summarise(packets: TelemetryPacket[], name: string, source: MissionSummary["source"]): MissionSummary {
  const n = packets.length;
  const t0 = n ? packets[0].missionTime : 0;
  const t1 = n ? packets[n - 1].missionTime : 0;

  // One pass with running accumulators. Mapping the buffer into per-channel
  // arrays first costs several full copies, which at a 1M-packet ceiling is
  // most of a second of frozen UI per recompute.
  let apogee = 0;
  let apogeeTime = 0;
  let maxAscent = -Infinity;
  let maxDescent = Infinity;
  let maxAccel = -Infinity;
  let minTemp: number | null = null;
  let maxTemp: number | null = null;
  let minPressure: number | null = null;
  let maxPressure: number | null = null;
  let minBattery: number | null = null;
  let rssiSum = 0;
  let rssiCount = 0;
  let windMax: number | null = null;
  let windSum = 0;
  let windCount = 0;
  let distance = 0;
  let locked = 0;

  for (let i = 0; i < n; i++) {
    const p = packets[i];
    if (p.altitude > apogee) {
      apogee = p.altitude;
      apogeeTime = p.missionTime;
    }
    if (p.verticalVelocity > maxAscent) maxAscent = p.verticalVelocity;
    if (p.verticalVelocity < maxDescent) maxDescent = p.verticalVelocity;
    const accel = Math.abs(p.accelerationZ);
    if (accel > maxAccel) maxAccel = accel;
    if (Number.isFinite(p.temperature)) {
      minTemp = minTemp === null ? p.temperature : Math.min(minTemp, p.temperature);
      maxTemp = maxTemp === null ? p.temperature : Math.max(maxTemp, p.temperature);
    }
    if (p.pressure > 0) {
      minPressure = minPressure === null ? p.pressure : Math.min(minPressure, p.pressure);
      maxPressure = maxPressure === null ? p.pressure : Math.max(maxPressure, p.pressure);
    }
    if (p.batteryVoltage > 0) {
      minBattery = minBattery === null ? p.batteryVoltage : Math.min(minBattery, p.batteryVoltage);
    }
    if (p.rssi !== 0) {
      rssiSum += p.rssi;
      rssiCount++;
    }
    if (typeof p.windSpeed === "number" && Number.isFinite(p.windSpeed)) {
      if (windMax === null || p.windSpeed > windMax) windMax = p.windSpeed;
      windSum += p.windSpeed;
      windCount++;
    }
    if (p.gpsSatellites >= 4) locked++;
    if (i > 0 && p.latitude) {
      const a = packets[i - 1];
      if (a.latitude) {
        const dLat = (p.latitude - a.latitude) * 111320;
        const dLon = (p.longitude - a.longitude) * 111320 * Math.cos((a.latitude * Math.PI) / 180);
        if (Number.isFinite(dLat) && Number.isFinite(dLon)) distance += Math.hypot(dLat, dLon);
      }
    }
  }

  const windEstimate = estimateDescentWind(packets);

  return {
    name,
    source,
    packets: n,
    duration: Math.max(0, t1 - t0),
    start: t0,
    end: t1,
    apogee,
    apogeeTime,
    maxAscentVelocity: n ? maxAscent : 0,
    maxDescentVelocity: n ? maxDescent : 0,
    maxAcceleration: n ? maxAccel : 0,
    minTemperature: minTemp,
    maxTemperature: maxTemp,
    minPressure,
    maxPressure,
    minBattery,
    avgRssi: rssiCount ? rssiSum / rssiCount : null,
    maxWindSpeed: windMax,
    avgWindSpeed: windCount ? windSum / windCount : null,
    distanceM: distance,
    gpsLockPct: n ? (locked / n) * 100 : 0,
    sampleHz: t1 > t0 ? n / (t1 - t0) : 0,
    descentWind: windEstimate.available
      ? {
          fromDirection: windEstimate.fromDirection,
          driftDirection: windEstimate.driftDirection,
          speed: windEstimate.speed,
          driftM: windEstimate.driftM,
          durationSec: windEstimate.durationSec,
          fixes: windEstimate.fixes,
        }
      : null,
  };
}

export async function readRecordingFile(file: File): Promise<Recording> {
  const text = await file.text();
  const isCsv = /\.csv$/i.test(file.name) || (!/\.json(l)?$/i.test(file.name) && text.trim().split(/\r?\n/)[0]?.includes(","));
  if (isCsv) {
    const { packets, warnings } = parseCsv(text);
    return { name: file.name, format: "CSV", packets, summary: summarise(packets, file.name, "RECORDING"), warnings };
  }
  const { packets, format, warnings } = parseJsonRecording(text);
  return { name: file.name, format, packets, summary: summarise(packets, file.name, "RECORDING"), warnings };
}
