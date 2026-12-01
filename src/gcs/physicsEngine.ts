/**
 * Deterministic physics-based simulation engine.
 *
 * Flight Plan → Physics Model → Simulated Telemetry
 *
 * Uses simplified but consistent atmospheric model, drag, and gravity
 * to produce internally consistent flight data.
 */
import type {
  FlightPlan,
  MissionState,
  PredictedPoint,
  TelemetryPacket,
} from "@/types/telemetry";

const G = 9.80665; // m/s²

// ─── Atmosphere model (ISA simplified) ──────────────────

function isaTemperature(h: number, tGround: number): number {
  // Lapse rate -6.5 °C per km
  return tGround - 0.0065 * Math.max(0, h);
}

function isaPressure(h: number, pGround: number): number {
  // Barometric formula
  const t0 = 288.15; // K
  const L = 0.0065;
  const t = t0 - L * Math.max(0, h);
  return pGround * Math.pow(t / t0, G / (L * 287.05));
}

function airDensity(h: number, tGround: number, pGround: number): number {
  const T = isaTemperature(h, tGround) + 273.15;
  const P = isaPressure(h, pGround) * 1000; // Pa
  return P / (287.05 * T);
}

// ─── Simulation state ───────────────────────────────────

interface SimState {
  time: number; // seconds from T0
  altitude: number; // m MSL
  velocity: number; // m/s vertical (positive up)
  latitude: number;
  longitude: number;
  roll: number;
  pitch: number;
  yaw: number;
  state: MissionState;
  deployed: boolean;
  landed: boolean;
}

function deg2rad(d: number) { return (d * Math.PI) / 180; }

// ─── Main simulation step ───────────────────────────────

export function simulateStep(
  fp: FlightPlan,
  prev: SimState,
  dt: number,
  noise: number = 0.3
): SimState {
  const s = { ...prev };
  s.time += dt;

  const {
    vehicle,
    parachute,
    launch,
    environment,
  } = fp;

  const h = Math.max(0, s.altitude - launch.altitude); // AGL

  // Air density at current altitude
  const rho = airDensity(s.altitude, environment.temperature, environment.pressure);

  // Dynamic pressure
  const vAbs = Math.abs(s.velocity);
  const q = 0.5 * rho * vAbs * vAbs;

  // Body drag area
  const Abody = vehicle.frontalArea;

  // Determine phase
  if (s.state === "STANDBY") {
    s.velocity = 0;
    s.altitude = launch.altitude;
    if (s.time >= 8) s.state = "ARMED";
  } else if (s.state === "ARMED") {
    s.velocity = 0;
    s.altitude = launch.altitude;
    if (s.time >= 12) {
      s.state = "LAUNCH";
      s.velocity = launch.initialVelocity || 2;
    }
  } else if (s.state === "LAUNCH") {
    // Powered/ascent initial kick
    const phase = Math.min(1, (s.time - 12) / 3);
    const thrustAccel = phase < 1 ? (1 - phase) * 30 : 0;
    const dragForce = q * vehicle.dragCoefficient * Abody;
    const dragAccel = dragForce / vehicle.mass;
    s.velocity += (thrustAccel - G + dragAccel * (s.velocity > 0 ? -1 : 1)) * dt;
    s.altitude += s.velocity * dt;
    if (s.altitude > 140 || s.time >= 15) s.state = "ASCENT";
  } else if (s.state === "ASCENT") {
    const dragForce = q * vehicle.dragCoefficient * Abody;
    const dragAccel = dragForce / vehicle.mass;
    s.velocity += (-G - dragAccel * Math.sign(s.velocity)) * dt;
    s.altitude += s.velocity * dt;

    // Wind drift
    const windLat = environment.windSpeed * Math.cos(deg2rad(environment.windDirection)) * dt / 111000;
    const windLon = environment.windSpeed * Math.sin(deg2rad(environment.windDirection)) * dt / (111000 * Math.cos(deg2rad(launch.latitude)));
    s.latitude += windLat;
    s.longitude += windLon;

    if (s.velocity <= 0 && h > 100) {
      s.state = "APOGEE";
    }
    if (s.altitude < launch.altitude) {
      s.altitude = launch.altitude;
      s.velocity = 0;
      s.state = "LANDED";
    }
  } else if (s.state === "APOGEE") {
    s.velocity += (-G) * dt;
    s.altitude += s.velocity * dt;

    if (!s.deployed && s.time - (fp.mission.expectedDuration * 0.22) >= parachute.deploymentDelay) {
      s.deployed = true;
    }
    if (s.deployed || s.velocity < -1) {
      s.state = "DESCENT";
    }
    if (s.altitude < launch.altitude) {
      s.altitude = launch.altitude;
      s.velocity = 0;
      s.state = "LANDED";
    }
  } else if (s.state === "DESCENT") {
    if (!s.deployed) s.deployed = true;

    // Parachute drag
    const chuteArea = parachute.enabled
      ? Math.PI * (parachute.diameter / 2) ** 2
      : 0;
    const effectiveArea = chuteArea + Abody;
    const cd = parachute.enabled ? parachute.dragCoefficient : vehicle.dragCoefficient;
    const dragForce = q * cd * effectiveArea;
    const dragAccel = dragForce / vehicle.mass;
    // Terminal velocity approach
    const accel = -G + dragAccel;
    s.velocity += accel * dt;
    // Terminal velocity limit
    const vTerminal = -Math.sqrt((2 * vehicle.mass * G) / (rho * cd * effectiveArea));
    if (s.velocity < vTerminal) s.velocity = vTerminal;
    s.altitude += s.velocity * dt;

    // Wind drift during descent
    const windLat = environment.windSpeed * 1.5 * Math.cos(deg2rad(environment.windDirection)) * dt / 111000;
    const windLon = environment.windSpeed * 1.5 * Math.sin(deg2rad(environment.windDirection)) * dt / (111000 * Math.cos(deg2rad(launch.latitude)));
    s.latitude += windLat;
    s.longitude += windLon;

    if (s.altitude <= launch.altitude + 1.5) {
      s.altitude = launch.altitude + 1.5;
      s.velocity = 0;
      s.state = "LANDED";
      s.landed = true;
    }
  } else if (s.state === "LANDED") {
    s.velocity = 0;
    if (s.time > 5) {
      s.state = "RECOVERY";
    }
  } else if (s.state === "RECOVERY") {
    s.velocity = 0;
  }

  // Orientation (simplified oscillation based on phase)
  const t = s.time;
  if (s.state === "ASCENT" || s.state === "LAUNCH") {
    s.roll = Math.sin(t * 0.9) * 12 + Math.cos(t * 1.4) * 4;
    s.pitch = Math.sin(t * 0.5) * 18 + 10;
    s.yaw = ((t * 12 + Math.sin(t * 0.3) * 25) % 360);
  } else if (s.state === "DESCENT" && s.deployed) {
    s.roll = Math.sin(t * 0.7) * 22 + Math.cos(t * 0.4) * 8;
    s.pitch = Math.sin(t * 0.6) * 15;
    s.yaw = ((t * 8 + Math.sin(t * 0.2) * 30) % 360);
  } else {
    s.roll = Math.sin(t * 0.3) * 2;
    s.pitch = Math.sin(t * 0.25) * 1;
    s.yaw = ((t * 2) % 360);
  }

  // Add noise
  s.roll += (Math.random() - 0.5) * noise;
  s.pitch += (Math.random() - 0.5) * noise;
  s.yaw = ((s.yaw + (Math.random() - 0.5) * noise * 2) % 360 + 360) % 360;

  return s;
}

// ─── Generate predicted trajectory ──────────────────────

export function generatePredictedTrajectory(
  fp: FlightPlan,
  dt: number = 0.25
): PredictedPoint[] {
  const points: PredictedPoint[] = [];
  let state: SimState = {
    time: 0,
    altitude: fp.launch.altitude,
    velocity: fp.launch.initialVelocity || 0,
    latitude: fp.launch.latitude,
    longitude: fp.launch.longitude,
    roll: 0,
    pitch: 0,
    yaw: 0,
    state: "STANDBY",
    deployed: false,
    landed: false,
  };

  const maxTime = fp.mission.expectedDuration + 60;

  for (let i = 0; i < maxTime / dt; i++) {
    state = simulateStep(fp, state, dt, 0);

    points.push({
      missionTime: state.time,
      altitude: Number(state.altitude.toFixed(2)),
      velocity: Number(state.velocity.toFixed(2)),
      acceleration: Number((-G + (state.state === "DESCENT" ? G * 0.6 : 0)).toFixed(2)),
      latitude: Number(state.latitude.toFixed(6)),
      longitude: Number(state.longitude.toFixed(6)),
      state: state.state,
    });

    if (state.landed && state.time > 5) break;
  }

  return points;
}

// ─── Generate simulation packet from physics ────────────

export function generatePhysicsPacket(
  fp: FlightPlan,
  elapsedSec: number,
  packetId: number,
  simState: SimState | null,
  dt: number = 0.1
): { packet: TelemetryPacket; newState: SimState } {
  let state = simState ?? {
    time: 0,
    altitude: fp.launch.altitude,
    velocity: fp.launch.initialVelocity || 0,
    latitude: fp.launch.latitude,
    longitude: fp.launch.longitude,
    roll: 0,
    pitch: 0,
    yaw: 0,
    state: "STANDBY" as MissionState,
    deployed: false,
    landed: false,
  };

  // Advance simulation to target time
  while (state.time < elapsedSec) {
    const stepDt = Math.min(dt, elapsedSec - state.time);
    state = simulateStep(fp, state, stepDt, 0.3);
  }

  const h = Math.max(0, state.altitude - fp.launch.altitude);
  const rho = airDensity(state.altitude, fp.environment.temperature, fp.environment.pressure);
  const vAbs = Math.abs(state.velocity);
  const q = 0.5 * rho * vAbs * vAbs;

  // Temperature with noise
  const tempBase = isaTemperature(state.altitude, fp.environment.temperature);
  const tempNoise = (Math.random() - 0.5) * 0.4;
  const tempSolar = state.state === "ASCENT" ? 1.5 : 0;

  // Battery: drain over time
  const maxTime = fp.mission.expectedDuration;
  const batteryVoltage = 8.35 - (state.time / maxTime) * 1.15
    - (state.state === "LAUNCH" ? 0.12 : 0)
    + (Math.random() - 0.5) * 0.015;
  const batteryCurrent = state.state === "LAUNCH" ? 1.1 + Math.random() * 0.3
    : state.state === "DESCENT" ? 0.42 + Math.random() * 0.12
    : 0.35 + Math.random() * 0.08;
  const batteryPercentage = Math.max(0, Math.min(100, ((batteryVoltage - 6.6) / (8.4 - 6.6)) * 100));

  // RSSI based on distance/altitude
  const dist = Math.sqrt(
    (state.latitude - fp.launch.latitude) ** 2 + (state.longitude - fp.launch.longitude) ** 2
  ) * 111000;
  const rssiBase = -58 - dist * 0.002 - (h > 500 ? (h - 500) * 0.008 : 0);
  const rssi = Math.max(-92, Math.min(-38, rssiBase + (Math.random() - 0.5) * 6 + Math.sin(state.time * 0.6) * 2));

  // Acceleration
  const accelZ = state.state === "LAUNCH" ? 25 + (Math.random() - 0.5) * 3
    : state.state === "DESCENT" ? G + state.velocity * 0.04 + (Math.random() - 0.5) * 0.3
    : G + (Math.random() - 0.5) * 0.15;
  const accelX = Math.sin(state.time * 1.9) * 0.6 + (Math.random() - 0.5) * 0.3
    + (state.state === "LAUNCH" ? (Math.random() - 0.5) * 2 : 0);
  const accelY = Math.cos(state.time * 1.7) * 0.5 + (Math.random() - 0.5) * 0.3;

  // Gyro
  const gyroX = Math.sin(state.time * 0.9) * 12 + Math.cos(state.time * 1.4) * 4 + (Math.random() - 0.5) * 1.2;
  const gyroY = Math.cos(state.time * 0.85) * 10 + Math.sin(state.time * 1.2) * 5 + (Math.random() - 0.5) * 1.2;
  const gyroZ = Math.sin(state.time * 0.6) * 18 + (state.state === "DESCENT" ? Math.sin(state.time * 0.4) * 22 : 0) + (Math.random() - 0.5) * 1.5;

  const gpsSats = state.state === "STANDBY" || state.state === "ARMED"
    ? 10 + Math.floor(Math.random() * 2)
    : 9 + Math.floor(Math.random() * 3);

  const packet: TelemetryPacket = {
    timestamp: Date.now(),
    packetId,
    missionTime: Number(state.time.toFixed(3)),
    dataSource: "SIMULATED",
    altitude: Number(state.altitude.toFixed(2)),
    verticalVelocity: Number(state.velocity.toFixed(2)),
    temperature: Number((tempBase + tempSolar + tempNoise).toFixed(1)),
    pressure: Number((isaPressure(state.altitude, fp.environment.pressure) / 10 + (Math.random() - 0.5) * 0.08).toFixed(2)),
    batteryVoltage: Number(batteryVoltage.toFixed(2)),
    batteryCurrent: Number(batteryCurrent.toFixed(2)),
    batteryPercentage: Number(batteryPercentage.toFixed(1)),
    latitude: Number((state.latitude + (Math.random() - 0.5) * 0.00008).toFixed(6)),
    longitude: Number((state.longitude + (Math.random() - 0.5) * 0.00008).toFixed(6)),
    gpsAltitude: Number((state.altitude + (Math.random() - 0.5) * 1.8).toFixed(1)),
    gpsSatellites: Math.max(0, Math.min(14, gpsSats)),
    accelerationX: Number(accelX.toFixed(3)),
    accelerationY: Number(accelY.toFixed(3)),
    accelerationZ: Number(accelZ.toFixed(3)),
    gyroX: Number(gyroX.toFixed(1)),
    gyroY: Number(gyroY.toFixed(1)),
    gyroZ: Number(gyroZ.toFixed(1)),
    roll: Number(state.roll.toFixed(1)),
    pitch: Number(state.pitch.toFixed(1)),
    yaw: Number(((state.yaw + 360) % 360).toFixed(1)),
    rssi: Number(rssi.toFixed(1)),
    state: state.state,
  };

  return { packet, newState: state };
}

// ─── Adaptive live prediction ───────────────────────────

export function updatePredictionWithLiveData(
  fp: FlightPlan,
  lastPacket: TelemetryPacket,
  predicted: PredictedPoint[],
  dt: number = 0.5
): PredictedPoint[] {
  // Create initial sim state from live packet
  const h = Math.max(0, lastPacket.altitude - fp.launch.altitude);
  const deployed = lastPacket.state === "DESCENT";

  let state: SimState = {
    time: lastPacket.missionTime,
    altitude: lastPacket.altitude,
    velocity: lastPacket.verticalVelocity,
    latitude: lastPacket.latitude,
    longitude: lastPacket.longitude,
    roll: lastPacket.roll,
    pitch: lastPacket.pitch,
    yaw: lastPacket.yaw,
    state: lastPacket.state,
    deployed,
    landed: lastPacket.state === "LANDED",
  };

  const futurePoints: PredictedPoint[] = [];
  const maxTime = fp.mission.expectedDuration + 60;

  for (let t = state.time; t < maxTime; t += dt) {
    state = simulateStep(fp, state, dt, 0);
    futurePoints.push({
      missionTime: state.time,
      altitude: Number(state.altitude.toFixed(2)),
      velocity: Number(state.velocity.toFixed(2)),
      acceleration: Number((-G + (state.state === "DESCENT" ? G * 0.6 : 0)).toFixed(2)),
      latitude: Number(state.latitude.toFixed(6)),
      longitude: Number(state.longitude.toFixed(6)),
      state: state.state,
    });
    if (state.landed && state.time > lastPacket.missionTime + 5) break;
  }

  return futurePoints;
}
