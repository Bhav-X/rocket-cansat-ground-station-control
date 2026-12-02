/**
 * Concentration by altitude (air-quality profiling).
 *
 * Samples are binned into equal altitude bands between the pad and apogee, and
 * ascent and descent are kept apart so canopy hysteresis and sensor response
 * lag stay visible instead of being averaged into one misleading number.
 *
 * Everything here is derived from the measurements: the UI must not present the
 * band means as anything other than "measured at these heights".
 */
import type { TelemetryPacket } from "@/types/telemetry";

export interface BandStat {
  n: number;
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  sigma: number | null;
}

export interface AltitudeBand {
  index: number;
  fromM: number;
  toM: number;
  midM: number;
  ascent: BandStat;
  descent: BandStat;
}

export interface TrackPoint {
  latitude: number;
  longitude: number;
  value: number;
  altitudeAgl: number;
  missionTime: number;
}

export interface AltitudeProfile {
  available: boolean;
  reason: string | null;
  unit: string;
  channelName: string;
  groundM: number;
  apogeeAgl: number;
  bandCount: number;
  bands: AltitudeBand[];
  ascentSamples: number;
  descentSamples: number;
  track: TrackPoint[];
  maxValue: number;
}

export const EMPTY_STAT: BandStat = { n: 0, mean: null, median: null, min: null, max: null, sigma: null };

export function channelReading(p: TelemetryPacket, channelId: string): number | undefined {
  const channel = p.ppmChannels?.find((c) => c.id === channelId);
  if (channel && Number.isFinite(channel.value)) return channel.value;
  if ((p.ppmChannels?.length ?? 0) === 0 && typeof p.ppm === "number" && Number.isFinite(p.ppm)) return p.ppm;
  return undefined;
}

function statsOf(values: number[]): BandStat {
  const n = values.length;
  if (n === 0) return EMPTY_STAT;
  let min = values[0];
  let max = values[0];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  const mean = sum / n;
  let variance = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    variance += d * d;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    n,
    mean,
    median,
    min,
    max,
    sigma: Math.sqrt(variance / n),
  };
}

const TRACK_LIMIT = 600;

export function buildAltitudeProfile(
  packets: TelemetryPacket[],
  channelId: string,
  channelName: string,
  unit: string,
  bandCount = 10,
): AltitudeProfile {
  const empty: AltitudeProfile = {
    available: false,
    reason: "no concentration samples in the buffer",
    unit,
    channelName,
    groundM: 0,
    apogeeAgl: 0,
    bandCount,
    bands: [],
    ascentSamples: 0,
    descentSamples: 0,
    track: [],
    maxValue: 0,
  };
  if (packets.length === 0) return empty;

  // Ground reference: the lowest reading in the first samples, so a pre-launch
  // pad offset does not shift every band.
  let groundM = packets[0].altitude;
  const head = packets.slice(0, Math.min(20, packets.length));
  for (const p of head) if (p.altitude < groundM) groundM = p.altitude;

  let apogeeIdx = 0;
  let apogeeAlt = -Infinity;
  for (let i = 0; i < packets.length; i++) {
    if (packets[i].altitude > apogeeAlt) {
      apogeeAlt = packets[i].altitude;
      apogeeIdx = i;
    }
  }
  const apogeeAgl = apogeeAlt - groundM;

  const values = packets.map((p) => channelReading(p, channelId));
  const any = values.some((v) => v !== undefined);
  if (!any) return { ...empty, groundM, apogeeAgl, reason: "the selected channel has no numeric readings" };
  if (!(apogeeAgl > 5)) {
    return { ...empty, groundM, apogeeAgl, reason: "flight never left the pad — no altitude range to profile" };
  }

  const bandWidth = apogeeAgl / bandCount;
  const ascentValues: number[][] = Array.from({ length: bandCount }, () => []);
  const descentValues: number[][] = Array.from({ length: bandCount }, () => []);

  let ascentSamples = 0;
  let descentSamples = 0;
  let maxValue = 0;

  for (let i = 0; i < packets.length; i++) {
    const v = values[i];
    if (v === undefined) continue;
    const agl = packets[i].altitude - groundM;
    if (agl < 0 || agl > apogeeAgl + bandWidth) continue;
    const idx = Math.min(bandCount - 1, Math.max(0, Math.floor(agl / bandWidth)));
    if (i <= apogeeIdx) {
      ascentValues[idx].push(v);
      ascentSamples++;
    } else {
      descentValues[idx].push(v);
      descentSamples++;
    }
    if (v > maxValue) maxValue = v;
  }

  const bands: AltitudeBand[] = Array.from({ length: bandCount }, (_, index) => ({
    index,
    fromM: index * bandWidth,
    toM: (index + 1) * bandWidth,
    midM: (index + 0.5) * bandWidth,
    ascent: statsOf(ascentValues[index]),
    descent: statsOf(descentValues[index]),
  }));

  // One point per sample for the coloured track, strided to keep the SVG small.
  const stride = Math.max(1, Math.ceil(packets.length / TRACK_LIMIT));
  const track: TrackPoint[] = [];
  for (let i = 0; i < packets.length; i += stride) {
    const v = values[i];
    const p = packets[i];
    if (v === undefined || !p.latitude || !p.longitude) continue;
    track.push({
      latitude: p.latitude,
      longitude: p.longitude,
      value: v,
      altitudeAgl: p.altitude - groundM,
      missionTime: p.missionTime,
    });
  }

  return {
    available: ascentSamples + descentSamples > 0,
    reason: null,
    unit,
    channelName,
    groundM,
    apogeeAgl,
    bandCount,
    bands,
    ascentSamples,
    descentSamples,
    track,
    maxValue,
  };
}
