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

export type DataSource = "LIVE" | "SIMULATED" | "PREDICTED" | "UNKNOWN";

export interface TelemetryPacket {
  timestamp: number; // epoch ms
  packetId: number;
  missionTime: number; // seconds since T0
  dataSource: DataSource;

  altitude: number; // m
  verticalVelocity: number; // m/s
  temperature: number; // C
  pressure: number; // kPa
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
}

export interface GcsSettings {
  missionName: string;
  teamName: string;
  groundStationName: string;
  wsUrl: string;
  cameraUrl: string;
  timeWindow: number; // seconds
  graphRate: number;
}

export type GcsTab =
  | "overview"
  | "telemetry"
  | "attitude"
  | "graphs"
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
] as const;
