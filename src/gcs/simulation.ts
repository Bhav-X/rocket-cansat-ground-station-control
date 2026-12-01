import type { TelemetryPacket, MissionState } from "@/types/telemetry";

export interface SimConfig {
  groundLat: number;
  groundLon: number;
}

const BASE_LAT = 12.9716;
const BASE_LON = 77.5946;

function clamp(n: number, a: number, b: number) { return Math.max(a, Math.min(b, n)); }
function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
function smoothstep(t: number) { return t * t * (3 - 2 * t); }

function pressureFromAltitude(h: number) {
  const p = 101.325 * Math.pow(1 - 2.25577e-5 * Math.max(0, h), 5.2559);
  return p;
}

export function generateSimPacket(elapsedSec: number, packetId: number): TelemetryPacket {
  const t = elapsedSec % 180;
  let state: MissionState = "STANDBY";
  let alt = 0;
  let vel = 0;
  let accelZ = 9.81;

  if (t < 8) {
    state = "STANDBY";
    alt = 1.2 + Math.sin(t * 1.7) * 0.4 + (Math.random() - 0.5) * 0.6;
    vel = (Math.random() - 0.5) * 0.3;
    accelZ = 9.81 + (Math.random() - 0.5) * 0.15;
  } else if (t < 12) {
    state = "ARMED";
    alt = 1.5 + (t - 8) * 0.2 + (Math.random() - 0.5) * 0.5;
    vel = 0.1 + (Math.random() - 0.5) * 0.4;
    accelZ = 9.81 + (Math.random() - 0.5) * 0.2;
  } else if (t < 15) {
    state = "LAUNCH";
    const p = (t - 12) / 3;
    const prog = smoothstep(p);
    alt = lerp(2, 140, prog) + (Math.random() - 0.5) * 1.2;
    vel = lerp(2, 38, prog) + (Math.random() - 0.5) * 1.5;
    accelZ = lerp(9.81, 38, Math.sin(p * Math.PI)) + (Math.random() - 0.5) * 1.0;
  } else if (t < 40) {
    state = "ASCENT";
    const p = (t - 15) / 25;
    const prog = smoothstep(p);
    alt = lerp(140, 905, prog) + Math.sin(t * 2.1) * 1.0 + (Math.random() - 0.5) * 1.0;
    vel = lerp(38, 3, prog) + Math.sin(t * 3) * 0.8 + (Math.random() - 0.5) * 0.6;
    accelZ = 9.81 - prog * 2 + Math.sin(t * 4) * 0.4;
  } else if (t < 48) {
    state = "APOGEE";
    const p = (t - 40) / 8;
    alt = 905 - Math.abs(Math.sin(p * Math.PI)) * 2 + (Math.random() - 0.5) * 0.7;
    vel = lerp(3, -2, p) + (Math.random() - 0.5) * 0.5;
    accelZ = 9.4 + Math.cos(p * Math.PI * 2) * 0.5;
  } else if (t < 150) {
    state = "DESCENT";
    const p = (t - 48) / 102;
    const prog = smoothstep(p);
    alt = lerp(903, 6, prog) + Math.sin(t * 1.3) * 1.8 + (Math.random() - 0.5) * 1.2;
    vel = -9.5 + Math.sin(t * 0.7) * 1.6 + (Math.random() - 0.5) * 0.9;
    accelZ = 9.81 + vel * 0.04 + (Math.random() - 0.5) * 0.3;
  } else if (t < 165) {
    state = "LANDED";
    const p = (t - 150) / 15;
    alt = lerp(6, 1.8, smoothstep(p)) + (Math.random() - 0.5) * 0.3;
    vel = lerp(-4, 0, smoothstep(p)) + (Math.random() - 0.5) * 0.2;
    accelZ = 9.81 + (Math.random() - 0.5) * 0.1;
  } else {
    state = "RECOVERY";
    alt = 1.6 + Math.sin(t * 0.5) * 0.2 + (Math.random() - 0.5) * 0.2;
    vel = (Math.random() - 0.5) * 0.15;
    accelZ = 9.81;
  }

  alt = Math.max(0, alt);
  const tempGround = 28.5;
  const temp = tempGround - alt * 0.0065 + Math.sin(t * 0.08) * 0.7 + (Math.random() - 0.5) * 0.4;
  const pressure = pressureFromAltitude(alt) + (Math.random() - 0.5) * 0.08;

  const batteryVoltage = 8.35 - (t / 180) * 1.15 - (state === "LAUNCH" ? 0.12 : 0) + (Math.random() - 0.5) * 0.015;
  const batteryCurrent = state === "LAUNCH" ? 1.1 + Math.random() * 0.3 : state === "DESCENT" ? 0.42 + Math.random() * 0.12 : 0.35 + Math.random() * 0.08;
  const batteryPercentage = clamp(((batteryVoltage - 6.6) / (8.4 - 6.6)) * 100, 0, 100);

  const drift = (() => {
    if (t < 12) return { dLat: 0, dLon: 0 };
    if (t < 40) {
      const p = (t - 12) / 28;
      return { dLat: p * 0.0042 * (0.9 + Math.sin(t * 0.2) * 0.05), dLon: p * 0.0038 * (0.9 + Math.cos(t * 0.18) * 0.05) };
    }
    if (t < 150) {
      const p = (t - 40) / 110;
      return { dLat: 0.0042 - p * 0.0015 + Math.sin(t * 0.15) * 0.00025, dLon: 0.0038 - p * 0.001 + Math.cos(t * 0.13) * 0.00025 };
    }
    return { dLat: 0.0027, dLon: 0.0028 };
  })();
  const lat = BASE_LAT + drift.dLat + (Math.random() - 0.5) * 0.00008;
  const lon = BASE_LON + drift.dLon + (Math.random() - 0.5) * 0.00008;
  const gpsAlt = alt + (Math.random() - 0.5) * 1.8;
  const gpsSats = state === "STANDBY" || state === "ARMED" ? 10 + Math.floor(Math.random() * 2) : state === "DESCENT" && t > 90 && t < 95 ? 6 : 9 + Math.floor(Math.random() * 3);

  const accelX = Math.sin(t * 1.9) * 0.6 + (Math.random() - 0.5) * 0.3 + (state === "LAUNCH" ? (Math.random() - 0.5) * 2 : 0);
  const accelY = Math.cos(t * 1.7) * 0.5 + (Math.random() - 0.5) * 0.3;

  const gyroX = Math.sin(t * 0.9) * 12 + Math.cos(t * 1.4) * 4 + (Math.random() - 0.5) * 1.2;
  const gyroY = Math.cos(t * 0.85) * 10 + Math.sin(t * 1.2) * 5 + (Math.random() - 0.5) * 1.2;
  const gyroZ = Math.sin(t * 0.6) * 18 + (state === "DESCENT" ? Math.sin(t * 0.4) * 22 : 0) + (Math.random() - 0.5) * 1.5;

  const roll = ((t * 6 + Math.sin(t * 0.7) * 15) % 360) - 180;
  const pitch = Math.sin(t * 0.5) * 18 + Math.cos(t * 0.9) * 6;
  const yaw = ((t * 12 + Math.sin(t * 0.3) * 25) % 360);

  const distFactor = Math.sqrt(drift.dLat * drift.dLat + drift.dLon * drift.dLon) * 111000;
  const rssiBase = -58 - distFactor * 0.002 - (alt > 500 ? (alt - 500) * 0.008 : 0);
  const rssi = clamp(rssiBase + (Math.random() - 0.5) * 6 + Math.sin(t * 0.6) * 2, -92, -38);

  return {
    timestamp: Date.now(),
    packetId,
    missionTime: t,
    dataSource: "SIMULATED",
    altitude: Number(alt.toFixed(2)),
    verticalVelocity: Number(vel.toFixed(2)),
    temperature: Number(temp.toFixed(1)),
    pressure: Number(pressure.toFixed(2)),
    batteryVoltage: Number(batteryVoltage.toFixed(2)),
    batteryCurrent: Number(batteryCurrent.toFixed(2)),
    batteryPercentage: Number(batteryPercentage.toFixed(1)),
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lon.toFixed(6)),
    gpsAltitude: Number(gpsAlt.toFixed(1)),
    gpsSatellites: clamp(gpsSats, 0, 14),
    accelerationX: Number(accelX.toFixed(2)),
    accelerationY: Number(accelY.toFixed(2)),
    accelerationZ: Number(accelZ.toFixed(2)),
    gyroX: Number(gyroX.toFixed(1)),
    gyroY: Number(gyroY.toFixed(1)),
    gyroZ: Number(gyroZ.toFixed(1)),
    roll: Number(roll.toFixed(1)),
    pitch: Number(pitch.toFixed(1)),
    yaw: Number(((yaw + 360) % 360).toFixed(1)),
    rssi: Number(rssi.toFixed(1)),
    state,
  };
}
