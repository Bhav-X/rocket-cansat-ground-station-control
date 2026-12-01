import type { FlightPlan } from "@/types/telemetry";

const FLIGHT_PLAN_KEY = "gcs_flight_plan_v1";

export const DEFAULT_FLIGHT_PLAN: FlightPlan = {
  id: "default",
  name: "Default CanSat Flight Plan",
  createdAt: Date.now(),
  vehicle: {
    mass: 0.35,
    diameter: 0.103,
    length: 0.15,
    dragCoefficient: 0.42,
    frontalArea: 0.00833,
    centerOfGravity: 0.075,
  },
  parachute: {
    enabled: true,
    diameter: 0.9,
    dragCoefficient: 1.3,
    deploymentAltitude: 200,
    deploymentDelay: 2,
  },
  propulsion: {
    enabled: false,
    motorType: "None (dropped from balloon/launcher)",
    totalImpulse: 0,
    burnDuration: 0,
    maxThrust: 0,
    thrustProfile: [],
  },
  launch: {
    latitude: 12.9716,
    longitude: 77.5946,
    altitude: 1.2,
    launchAngle: 90,
    initialVelocity: 0,
  },
  environment: {
    windSpeed: 2.5,
    windDirection: 225,
    temperature: 28.5,
    pressure: 101.3,
    airDensity: 1.18,
  },
  mission: {
    expectedDuration: 180,
    flightPhases: ["STANDBY", "ARMED", "LAUNCH", "ASCENT", "APOGEE", "DESCENT", "LANDED"],
    deploymentEvents: ["Parachute deployment at apogee + 2s or 200m AGL"],
    landingAssumptions: "Flat terrain, no wind shear above 200m",
  },
};

export function loadFlightPlan(): FlightPlan {
  try {
    const raw = localStorage.getItem(FLIGHT_PLAN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FlightPlan;
      // Merge with defaults for forward compatibility
      return { ...DEFAULT_FLIGHT_PLAN, ...parsed };
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_FLIGHT_PLAN, id: crypto.randomUUID?.() ?? Date.now().toString(), createdAt: Date.now() };
}

export function saveFlightPlan(fp: FlightPlan): void {
  try {
    localStorage.setItem(FLIGHT_PLAN_KEY, JSON.stringify(fp));
  } catch { /* ignore */ }
}

export function deleteFlightPlan(): void {
  try {
    localStorage.removeItem(FLIGHT_PLAN_KEY);
  } catch { /* ignore */ }
}
