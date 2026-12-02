import type { GraphConfig } from "./components";

/**
 * Every telemetry graph lives here so the Mission Control overview and the
 * Graphs tab render exactly the same series, colours and units.
 */
export interface GraphGroup {
  id: string;
  label: string;
  hint: string;
  graphs: GraphConfig[];
  /** Only rendered when the telemetry actually carries the field. */
  requires?: "ppm" | "wind" | "windSpeed" | "humidity";
}

export const ALTITUDE_GRAPH: GraphConfig = {
  title: "Altitude",
  unit: "m",
  keys: [
    { k: "altitude", color: "#38bdf8", name: "BARO ALT" },
    { k: "gpsAltitude", color: "#7dd3fc", name: "GPS ALT", dash: true },
  ],
};

export const VELOCITY_GRAPH: GraphConfig = {
  title: "Vertical Velocity",
  unit: "m/s",
  keys: [{ k: "verticalVelocity", color: "#34d399", name: "V/S" }],
  refs: [{ y: 0, color: "rgba(148,163,184,0.35)" }],
};

export const ACCELERATION_GRAPH: GraphConfig = {
  title: "Acceleration",
  unit: "m/s²",
  keys: [
    { k: "accelerationX", color: "#f43f5e", name: "AX" },
    { k: "accelerationY", color: "#38bdf8", name: "AY" },
    { k: "accelerationZ", color: "#34d399", name: "AZ" },
  ],
};

export const ATTITUDE_GRAPH: GraphConfig = {
  title: "Attitude",
  unit: "°",
  keys: [
    { k: "roll", color: "#f43f5e", name: "ROLL" },
    { k: "pitch", color: "#38bdf8", name: "PITCH" },
    { k: "yaw", color: "#a78bfa", name: "YAW" },
  ],
};

export const GYRO_GRAPH: GraphConfig = {
  title: "Angular Rate",
  unit: "°/s",
  keys: [
    { k: "gyroX", color: "#f43f5e", name: "GX" },
    { k: "gyroY", color: "#38bdf8", name: "GY" },
    { k: "gyroZ", color: "#fbbf24", name: "GZ" },
  ],
};

export const TEMPERATURE_GRAPH: GraphConfig = {
  title: "Temperature",
  unit: "°C",
  keys: [{ k: "temperature", color: "#fbbf24", name: "TEMP" }],
};

export const PRESSURE_GRAPH: GraphConfig = {
  title: "Barometric Pressure",
  unit: "kPa",
  keys: [{ k: "pressure", color: "#a78bfa", name: "PRESSURE" }],
};

export const HUMIDITY_GRAPH: GraphConfig = {
  title: "Relative Humidity",
  unit: "%RH",
  keys: [{ k: "humidity", color: "#22d3ee", name: "RH" }],
  yMin: 0,
  yMax: 100,
};

export const PPM_GRAPH: GraphConfig = {
  title: "Gas Concentration",
  unit: "ppm",
  keys: [{ k: "ppm", color: "#fb923c", name: "PPM" }],
};

export const GPS_ALTITUDE_GRAPH: GraphConfig = {
  title: "GNSS Altitude",
  unit: "m",
  keys: [{ k: "gpsAltitude", color: "#38bdf8", name: "GPS ALT" }],
};

export const SATELLITES_GRAPH: GraphConfig = {
  title: "GNSS Satellites",
  unit: "sats",
  keys: [{ k: "gpsSatellites", color: "#34d399", name: "SATS" }],
  yMin: 0,
  yMax: 16,
  refs: [{ y: 4, color: "rgba(244,63,94,0.4)" }],
};

export const WIND_DIRECTION_GRAPH: GraphConfig = {
  title: "Wind Direction",
  unit: "°",
  keys: [{ k: "windDirection", color: "#22d3ee", name: "DIR" }],
  domain: [0, 360],
  ticks: [0, 90, 180, 270, 360],
  compass: true,
};

export const WIND_SPEED_GRAPH: GraphConfig = {
  title: "Wind Speed",
  unit: "m/s",
  keys: [{ k: "windSpeed", color: "#a78bfa", name: "SPEED" }],
  yMin: 0,
};

export const BATTERY_VOLTAGE_GRAPH: GraphConfig = {
  title: "Battery Voltage",
  unit: "V",
  keys: [{ k: "batteryVoltage", color: "#34d399", name: "VOLTAGE" }],
  refs: [{ y: 7, color: "rgba(244,63,94,0.35)" }],
};

export const BATTERY_CURRENT_GRAPH: GraphConfig = {
  title: "Battery Current",
  unit: "A",
  keys: [{ k: "batteryCurrent", color: "#fbbf24", name: "CURRENT" }],
  yMin: 0,
};

export const BATTERY_PCT_GRAPH: GraphConfig = {
  title: "Battery Charge",
  unit: "%",
  keys: [{ k: "batteryPercentage", color: "#22d3ee", name: "CHARGE" }],
  yMin: 0,
  yMax: 100,
};

export const RSSI_GRAPH: GraphConfig = {
  title: "Link Signal (RSSI)",
  unit: "dBm",
  keys: [{ k: "rssi", color: "#38bdf8", name: "RSSI" }],
  refs: [{ y: -82, color: "rgba(251,191,36,0.35)" }],
};

export function buildGraphGroups(has: { ppm: boolean; wind: boolean; windSpeed: boolean; humidity: boolean }): GraphGroup[] {
  const groups: GraphGroup[] = [
    {
      id: "flight",
      label: "Flight Dynamics",
      hint: "Altitude, velocity, inertial and attitude channels",
      graphs: [ALTITUDE_GRAPH, VELOCITY_GRAPH, ACCELERATION_GRAPH, ATTITUDE_GRAPH, GYRO_GRAPH],
    },
    {
      id: "environment",
      label: "Environmental",
      hint: "Onboard atmosphere and gas sensing",
      graphs: has.humidity ? [TEMPERATURE_GRAPH, PRESSURE_GRAPH, HUMIDITY_GRAPH] : [TEMPERATURE_GRAPH, PRESSURE_GRAPH],
    },
    {
      id: "gnss",
      label: "GNSS / Position",
      hint: "Satellite-derived altitude and constellation health",
      graphs: [GPS_ALTITUDE_GRAPH, SATELLITES_GRAPH],
    },
    {
      id: "power",
      label: "Power",
      hint: "Battery voltage, current draw and state of charge",
      graphs: [BATTERY_VOLTAGE_GRAPH, BATTERY_CURRENT_GRAPH, BATTERY_PCT_GRAPH],
    },
    {
      id: "link",
      label: "Communications",
      hint: "Radio link margin",
      graphs: [RSSI_GRAPH],
    },
  ];

  if (has.wind || has.windSpeed) {
    groups.splice(3, 0, {
      id: "wind",
      label: "Wind Analysis",
      hint: "Ground-station anemometer / vane",
      graphs: [...(has.wind ? [WIND_DIRECTION_GRAPH] : []), ...(has.windSpeed ? [WIND_SPEED_GRAPH] : [])],
    });
  }
  if (has.ppm) {
    groups.splice(2, 0, {
      id: "ppm",
      label: "Gas / PPM",
      hint: "Concentration channels reported by the vehicle",
      graphs: [PPM_GRAPH],
    });
  }
  return groups;
}
