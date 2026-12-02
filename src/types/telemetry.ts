export type MissionState =
  | "STANDBY"
  | "ARMED"
  | "LAUNCH"
  | "ASCENT"
  | "APOGEE"
  | "DESCENT"
  | "PAYLOAD"
  | "LANDED"
  | "RECOVERY"
  | "SIMULATION"
  | "LINK_LOST";

/**
 * Provenance of a value. The UI must never present SIMULATED / PREDICTED /
 * RECORDED data as if it were measured live telemetry.
 */
export type DataSource = "LIVE" | "SIMULATED" | "PREDICTED" | "RECORDED" | "UNKNOWN";

/** A single gas / particulate concentration channel (e.g. MQ-135, SGP30, PMS). */
export interface PpmChannel {
  id: string;
  name: string;
  value: number;
  unit: string;
}

export interface TelemetryPacket {
  timestamp: number; // epoch ms
  packetId: number;
  missionTime: number; // seconds since T0
  dataSource: DataSource;

  altitude: number; // m
  verticalVelocity: number; // m/s
  temperature: number; // C
  pressure: number; // kPa
  humidity?: number; // % RH (optional — only if the vehicle reports it)
  batteryVoltage: number; // V
  batteryCurrent: number; // A
  batteryPercentage: number; // 0-100

  latitude: number;
  longitude: number;
  gpsAltitude: number;
  gpsSatellites: number;

  accelerationX: number;
  accelerationY: number;
  accelerationZ: number;

  gyroX: number;
  gyroY: number;
  gyroZ: number;

  roll: number;
  pitch: number;
  yaw: number;

  /** PPM concentration — optional, only present when a gas sensor is fitted. */
  ppm?: number;
  /** Additional PPM channels, each with its own id/name/unit. */
  ppmChannels?: PpmChannel[];
  /** Wind speed in m/s — only present when the ground station measures it. */
  windSpeed?: number;
  /** Wind direction in degrees from true north — only present with a vane/compass. */
  windDirection?: number;

  rssi: number; // dBm
  packetLoss?: number;
  state: MissionState;
}

export interface AlertEvent {
  id: string;
  time: string;
  missionTime: number;
  level: "INFO" | "WARNING" | "ERROR" | "CRITICAL";
  message: string;
  category?: "LINK" | "GPS" | "POWER" | "SENSOR" | "FLIGHT" | "SYSTEM" | "CMD" | "PLAYBACK";
}

export interface GcsSettings {
  missionName: string;
  teamName: string;
  groundStationName: string;
  wsUrl: string;
  cameraUrl: string;
  timeWindow: number; // seconds
  graphRate: number;
  ppmConfig: PpmConfig;
  windConfig: WindConfig;
}

/** PPM sensor description. The gas is never assumed — it is user configurable. */
export interface PpmConfig {
  sensorId: string;
  name: string;
  unit: string;
  gas: string;
  /** displayed = raw * slope + offset — applies to the flat `ppm` field only. */
  slope: number;
  offset: number;
  maxValue: number; // gauge full-scale
  /**
   * Per-channel calibration, keyed by the channel id the payload sends.
   * Channels without an entry are displayed exactly as measured (×1, +0), so a
   * gas slope can never silently rescale a PM2.5 reading in µg/m³.
   */
  channelCal?: Record<string, { slope: number; offset: number }>;
}

export interface WindConfig {
  /** True when the connected sensor also reports speed (anemometer). */
  hasSpeed: boolean;
  label: string;
}

export type SensorState = "OK" | "WARN" | "STALE" | "ABSENT" | "ERROR";

export interface SensorStatus {
  id: string;
  label: string;
  state: SensorState;
  detail: string;
  source: "LIVE" | "SIM" | "RECORDED";
}

export interface PhaseSegment {
  state: MissionState;
  start: number;
  end: number;
}

export interface PacketStats {
  received: number;
  valid: number;
  invalid: number;
  duplicates: number;
  outOfOrder: number;
  gapLost: number;
  lossPct: number;
  rateHz: number;
  bytesIn: number;
  lastIntervalMs: number;
  jitterMs: number;
}

export interface PpmStats {
  id: string;
  name: string;
  unit: string;
  current: number;
  min: number;
  max: number;
  avg: number;
  samples: number;
  updatedAt: number;
}

export interface WindStats {
  available: boolean;
  speedAvailable: boolean;
  direction: number;
  cardinal: string;
  speed: number | null;
  avgSpeed: number | null;
  maxSpeed: number | null;
  avgDirection: number | null;
  samples: number;
}

export interface MissionSummary {
  name: string;
  source: "RECORDING" | "SESSION" | "SIMULATION";
  packets: number;
  duration: number;
  start: number;
  end: number;
  apogee: number;
  apogeeTime: number;
  maxAscentVelocity: number;
  maxDescentVelocity: number;
  maxAcceleration: number;
  minTemperature: number | null;
  maxTemperature: number | null;
  minPressure: number | null;
  maxPressure: number | null;
  minBattery: number | null;
  avgRssi: number | null;
  maxWindSpeed: number | null;
  avgWindSpeed: number | null;
  distanceM: number;
  gpsLockPct: number;
  sampleHz: number;
  /** Wind estimated from the apogee → landing drift; null when not enough fixes. */
  descentWind?: DescentWindSummary | null;
}

/** Depth-averaged wind derived from GPS drift under the canopy. Not a vane reading. */
export interface DescentWindSummary {
  /** Meteorological convention: the bearing the wind comes FROM, degrees. */
  fromDirection: number;
  /** Bearing the vehicle actually drifted toward, degrees. */
  driftDirection: number;
  speed: number; // m/s
  driftM: number;
  durationSec: number;
  fixes: number;
}

export type GcsTab =
  | "overview"
  | "telemetry"
  | "attitude"
  | "graphs"
  | "gps"
  | "ppm"
  | "wind"
  | "timeline"
  | "playback"
  | "packets"
  | "serial"
  | "system"
  | "flightplanning"
  | "prediction";

// ─── Flight Plan ────────────────────────────────────────

export interface VehicleParams {
  mass: number; // kg
  diameter: number; // m
  length: number; // m
  dragCoefficient: number;
  frontalArea: number; // m²
  centerOfGravity: number; // m from nose
}

export interface ParachuteParams {
  enabled: boolean;
  diameter: number; // m
  dragCoefficient: number;
  deploymentAltitude: number; // m AGL
  deploymentDelay: number; // seconds after apogee
}

export interface PropulsionParams {
  enabled: boolean;
  motorType: string;
  totalImpulse: number; // N·s
  burnDuration: number; // s
  maxThrust: number; // N
  thrustProfile: Array<{ time: number; thrust: number }>;
}

export interface LaunchParams {
  latitude: number;
  longitude: number;
  altitude: number; // m MSL
  launchAngle: number; // degrees from horizontal
  initialVelocity: number; // m/s
}

export interface EnvironmentParams {
  windSpeed: number; // m/s
  windDirection: number; // degrees from north
  temperature: number; // °C at ground level
  pressure: number; // kPa at ground level
  airDensity: number; // kg/m³
}

export interface MissionParams {
  expectedDuration: number; // seconds
  flightPhases: string[];
  deploymentEvents: string[];
  landingAssumptions: string;
}

export interface FlightPlan {
  id: string;
  name: string;
  createdAt: number;
  vehicle: VehicleParams;
  parachute: ParachuteParams;
  propulsion: PropulsionParams;
  launch: LaunchParams;
  environment: EnvironmentParams;
  mission: MissionParams;
}

export interface PredictedPoint {
  missionTime: number;
  altitude: number;
  velocity: number;
  acceleration: number;
  latitude: number;
  longitude: number;
  state: MissionState;
}

export interface PredictionState {
  status: "IDLE" | "COMPUTING" | "READY" | "ACTIVE" | "FALLBACK" | "ERROR";
  predicted: PredictedPoint[];
  fallbackAnchor: TelemetryPacket | null;
  fallbackStartTime: number | null;
  lastUpdate: number;
}

// ─── Serial Monitor ─────────────────────────────────────

export type SerialLevel = "INFO" | "WARN" | "ERROR" | "RAW";
export interface SerialMessage {
  id: string;
  timestamp: number;
  timeStr: string;
  level: SerialLevel;
  source: string;
  message: string;
}

export const MISSION_STATES_ORDERED: MissionState[] = [
  "STANDBY",
  "ARMED",
  "LAUNCH",
  "ASCENT",
  "APOGEE",
  "DESCENT",
  "LANDED",
];

export const STATE_COLORS: Record<string, string> = {
  STANDBY: "#94a3b8",
  ARMED: "#fbbf24",
  LAUNCH: "#f97316",
  ASCENT: "#38bdf8",
  APOGEE: "#a78bfa",
  DESCENT: "#fbbf24",
  PAYLOAD: "#22d3ee",
  LANDED: "#34d399",
  RECOVERY: "#34d399",
  SIMULATION: "#fbbf24",
  LINK_LOST: "#f43f5e",
};

export const CSV_HEADERS = [
  "timestamp",
  "mission_time",
  "packet_id",
  "altitude",
  "vertical_velocity",
  "temperature",
  "pressure",
  "battery_voltage",
  "battery_current",
  "battery_percentage",
  "latitude",
  "longitude",
  "gps_altitude",
  "gps_satellites",
  "acceleration_x",
  "acceleration_y",
  "acceleration_z",
  "gyro_x",
  "gyro_y",
  "gyro_z",
  "roll",
  "pitch",
  "yaw",
  "rssi",
  "state",
  // Appended in v3 — older recordings without these columns still import.
  "humidity",
  "ppm",
  "wind_speed",
  "wind_direction",
] as const;
