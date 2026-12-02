/**
 * Wind estimated from the descent drift (apogee → landing).
 *
 * Under a canopy the vehicle's horizontal airspeed is close to zero, so its
 * ground velocity is a reasonable proxy for the wind. This is a *derived*
 * quantity: it is the depth-averaged wind over the descent column, not a vane
 * or anemometer measurement, and the UI must label it as such.
 *
 * Method: least-squares fit of latitude/longitude against mission time over
 * usable descent fixes (≥4 satellites, first few seconds after apogee skipped
 * so the parachute deployment swing does not bias the fit).
 */
import type { DescentWindSummary, TelemetryPacket } from "@/types/telemetry";
import { cardinal } from "./telemetryParse";

export interface DescentWindEstimate extends DescentWindSummary {
  available: boolean;
  cardinal: string;
  reason: string | null;
}

const MIN_FIXES = 10;
const MIN_SECONDS = 8;
const SETTLE_SECONDS = 5;
const MIN_SPEED = 0.05; // m/s — below this the drift is noise

/**
 * Cap on fixes fed to the least-squares fit.
 *
 * A straight line through 2,000 evenly spaced fixes is indistinguishable from
 * one through 100,000, but the fold runs once a second on the whole buffer, so
 * decimating keeps it cheap enough not to stutter the GUI.
 */
const MAX_FIT_FIXES = 2_000;

export const EMPTY_DESCENT_WIND: DescentWindEstimate = {
  available: false,
  fromDirection: 0,
  driftDirection: 0,
  cardinal: "—",
  speed: 0,
  driftM: 0,
  durationSec: 0,
  fixes: 0,
  reason: "no descent fixes yet",
};

function mean(values: number[]): number {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return values.length ? sum / values.length : 0;
}

export function estimateDescentWind(packets: TelemetryPacket[]): DescentWindEstimate {
  if (packets.length < 5) return EMPTY_DESCENT_WIND;

  // Apogee from barometric altitude: the highest sample in the buffer.
  let apogeeIdx = 0;
  let apogeeAlt = -Infinity;
  for (let i = 0; i < packets.length; i++) {
    if (packets[i].altitude > apogeeAlt) {
      apogeeAlt = packets[i].altitude;
      apogeeIdx = i;
    }
  }

  const settleAfter = packets[apogeeIdx].missionTime + SETTLE_SECONDS;

  // Count usable fixes first so the fit can be evenly decimated. The count is
  // what the UI reports; only MAX_FIT_FIXES of them enter the least-squares sum.
  let usable = 0;
  for (let i = apogeeIdx; i < packets.length; i++) {
    const p = packets[i];
    if (p.missionTime < settleAfter) continue;
    if (!p.latitude || !p.longitude) continue;
    if ((p.gpsSatellites ?? 0) < 4) continue;
    usable++;
  }

  const n = usable;
  if (n < MIN_FIXES) {
    return { ...EMPTY_DESCENT_WIND, fixes: n, reason: `only ${n} usable descent fixes (need ${MIN_FIXES})` };
  }

  const stride = Math.max(1, Math.ceil(n / MAX_FIT_FIXES));
  const times: number[] = [];
  const lats: number[] = [];
  const lons: number[] = [];

  let firstLat = 0;
  let firstLon = 0;
  let lastLat = 0;
  let lastLon = 0;
  let seen = 0;

  for (let i = apogeeIdx; i < packets.length; i++) {
    const p = packets[i];
    if (p.missionTime < settleAfter) continue;
    if (!p.latitude || !p.longitude) continue;
    if ((p.gpsSatellites ?? 0) < 4) continue;
    // Always keep the first and the final fix so drift distance spans the descent.
    const include = seen % stride === 0 || seen === n - 1;
    seen++;
    if (!include) continue;
    if (times.length === 0) {
      firstLat = p.latitude;
      firstLon = p.longitude;
    }
    lastLat = p.latitude;
    lastLon = p.longitude;
    times.push(p.missionTime);
    lats.push(p.latitude);
    lons.push(p.longitude);
  }

  const m = times.length;
  const durationSec = times[m - 1] - times[0];
  if (durationSec < MIN_SECONDS) {
    return {
      ...EMPTY_DESCENT_WIND,
      fixes: n,
      durationSec,
      reason: `descent too short to fit (${durationSec.toFixed(0)} s)`,
    };
  }

  const meanT = mean(times);
  const meanLat = mean(lats);
  const meanLon = mean(lons);

  let sxx = 0;
  let sxLat = 0;
  let sxLon = 0;
  for (let i = 0; i < m; i++) {
    const dt = times[i] - meanT;
    sxx += dt * dt;
    sxLat += dt * (lats[i] - meanLat);
    sxLon += dt * (lons[i] - meanLon);
  }
  if (sxx <= 0) {
    return { ...EMPTY_DESCENT_WIND, fixes: n, durationSec, reason: "descent fixes share one timestamp" };
  }

  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.cos((meanLat * Math.PI) / 180);
  const north = (sxLat / sxx) * mPerDegLat;
  const east = (sxLon / sxx) * mPerDegLon;

  const speed = Math.hypot(north, east);
  if (!Number.isFinite(speed) || speed < MIN_SPEED) {
    return {
      ...EMPTY_DESCENT_WIND,
      fixes: n,
      durationSec,
      reason: "no measurable horizontal drift (vehicle essentially vertical)",
    };
  }

  const driftDirection = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
  const fromDirection = (driftDirection + 180) % 360;
  const driftM = Math.hypot((lastLat - firstLat) * mPerDegLat, (lastLon - firstLon) * mPerDegLon);

  return {
    available: true,
    fromDirection,
    driftDirection,
    cardinal: cardinal(fromDirection),
    speed,
    driftM,
    durationSec,
    fixes: n,
    reason: null,
  };
}
