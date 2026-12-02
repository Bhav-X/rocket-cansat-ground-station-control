/**
 * Ground track projection.
 *
 * A lightweight equirectangular projection of the received GPS fixes. No tile
 * server, no API key — it works offline at the field and renders identically
 * during recorded playback because it consumes the same packet list.
 */
import { useMemo } from "react";
import type { PredictedPoint, TelemetryPacket } from "@/types/telemetry";
import { Pill } from "./components";

interface Props {
  packets: TelemetryPacket[];
  /** Changes whenever the buffer gains packets; the array identity may not. */
  revision?: number;
  prediction?: PredictedPoint[];
  launch?: { latitude: number; longitude: number };
  height?: number;
  className?: string;
  showAltitudeScale?: boolean;
}

const ALT_BUCKETS = [
  { limit: 50, color: "#34d399", label: "<50 m" },
  { limit: 200, color: "#22d3ee", label: "50-200 m" },
  { limit: 500, color: "#38bdf8", label: "200-500 m" },
  { limit: 1000, color: "#a78bfa", label: ">500 m" },
  { limit: Infinity, color: "#f472b6", label: ">1 km" },
];

function bucketColor(alt: number) {
  return ALT_BUCKETS.find((b) => alt < b.limit)?.color ?? "#38bdf8";
}

function fmtDistance(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(0)} m`;
}

export default function GroundTrack({ packets, revision, prediction, launch, height = 200, className = "", showAltitudeScale = true }: Props) {
  const geom = useMemo(() => {
    // Stride before measuring: a 1M-packet buffer would otherwise build
    // million-entry arrays and overflow Math.min/max on the spread.
    const bboxStride = Math.max(1, Math.ceil(packets.length / 4000));
    const sampled =
      bboxStride === 1 ? packets : packets.filter((_, i) => i % bboxStride === 0 || i === packets.length - 1);
    const fixes = sampled.filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && (p.latitude !== 0 || p.longitude !== 0));
    const pred = (prediction ?? []).filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
    const lat0 = launch?.latitude ?? fixes[0]?.latitude ?? 0;
    const lon0 = launch?.longitude ?? fixes[0]?.longitude ?? 0;

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const p of [...fixes, ...pred]) {
      if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) continue;
      if (p.latitude < minLat) minLat = p.latitude;
      if (p.latitude > maxLat) maxLat = p.latitude;
      if (p.longitude < minLon) minLon = p.longitude;
      if (p.longitude > maxLon) maxLon = p.longitude;
    }
    if (!Number.isFinite(minLat) || !Number.isFinite(minLon)) return null;
    if (Number.isFinite(lat0)) {
      minLat = Math.min(minLat, lat0);
      maxLat = Math.max(maxLat, lat0);
    }
    if (Number.isFinite(lon0)) {
      minLon = Math.min(minLon, lon0);
      maxLon = Math.max(maxLon, lon0);
    }
    const spanLat = Math.max(maxLat - minLat, 1e-5);
    const spanLon = Math.max(maxLon - minLon, 1e-5);
    // Keep at least ~30 m of span so a stationary vehicle looks stationary, not zoomed noise.
    const minSpan = 0.00027;
    if (spanLat < minSpan) {
      const mid = (minLat + maxLat) / 2;
      minLat = mid - minSpan / 2;
      maxLat = mid + minSpan / 2;
    }
    if (spanLon < minSpan) {
      const mid = (minLon + maxLon) / 2;
      minLon = mid - minSpan / 2;
      maxLon = mid + minSpan / 2;
    }
    const padLat = (maxLat - minLat) * 0.12;
    const padLon = (maxLon - minLon) * 0.12;
    minLat -= padLat;
    maxLat += padLat;
    minLon -= padLon;
    maxLon += padLon;
    const dLat = maxLat - minLat || 1e-5;
    const dLon = maxLon - minLon || 1e-5;

    const project = (lat: number, lon: number) => ({
      x: ((lon - minLon) / dLon) * 100,
      y: 100 - ((lat - minLat) / dLat) * 100,
    });

    // Decimate dense 10 Hz fixes so the trace reads as a flight path, not a
    // scribble of GPS jitter. Always keep the first and last fix.
    const maxPoints = 320;
    const stride = Math.max(1, Math.ceil(fixes.length / maxPoints));
    const trace = fixes.filter((_, i) => i % stride === 0 || i === fixes.length - 1);

    const segments: Array<{ points: string; color: string }> = [];
    let chunk: Array<{ x: number; y: number }> = [];
    let chunkColor = "";
    for (const p of trace) {
      const pt = project(p.latitude, p.longitude);
      const color = bucketColor(p.altitude);
      if (color !== chunkColor) {
        if (chunk.length > 1) segments.push({ points: chunk.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(" "), color: chunkColor });
        chunk = chunk.length ? [chunk[chunk.length - 1]] : [];
        chunkColor = color;
      }
      chunk.push(pt);
    }
    if (chunk.length > 1) segments.push({ points: chunk.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(" "), color: chunkColor });

    const meterSpan = Math.hypot(dLat * 111320, dLon * 111320 * Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180)));
    const current = fixes.length ? project(fixes[fixes.length - 1].latitude, fixes[fixes.length - 1].longitude) : null;
    const start = fixes.length ? project(fixes[0].latitude, fixes[0].longitude) : null;
    const gs = project(lat0, lon0);
    const predPath = pred.length > 1 ? pred.map((p) => { const { x, y } = project(p.latitude, p.longitude); return `${x.toFixed(2)},${y.toFixed(2)}`; }).join(" ") : "";

    // Distance from the launch point for the newest fix.
    let distance = 0;
    if (fixes.length) {
      const last = fixes[fixes.length - 1];
      const dLatM = (last.latitude - lat0) * 111320;
      const dLonM = (last.longitude - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180);
      distance = Math.hypot(dLatM, dLonM);
    }

    return { segments, current, start, gs, predPath, meterSpan, distance, fixes: fixes.length, project, last: fixes[fixes.length - 1] };
  }, [packets, revision, prediction, launch]);

  return (
    <div className={`relative overflow-hidden bg-[#040a16] ${className}`} style={{ minHeight: height }}>
      <div className="absolute inset-0 gcs-grid-bg opacity-40" />

      {!geom || geom.fixes === 0 ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
          <span className="text-[10px] tracking-[0.24em] font-bold text-slate-600">NO GNSS FIX</span>
          <span className="text-[9px] tracking-widest text-slate-700">Ground track appears once the receiver reports a position</span>
        </div>
      ) : (
        <>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            {/* range rings */}
            {[18, 34, 50].map((r) => (
              <circle key={r} cx={geom.gs.x} cy={geom.gs.y} r={r} fill="none" stroke="rgba(56,189,248,0.10)" strokeWidth="0.3" />
            ))}
            {geom.predPath && (
              <polyline points={geom.predPath} fill="none" stroke="rgba(125,211,252,0.45)" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="3 3" />
            )}
            {geom.segments.map((s, i) => (
              <g key={i}>
                <polyline
                  points={s.points}
                  fill="none"
                  stroke={s.color}
                  strokeOpacity="0.16"
                  strokeWidth={4}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <polyline
                  points={s.points}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
            ))}
            {/* ground station */}
            <g>
              <circle cx={geom.gs.x} cy={geom.gs.y} r="1.5" fill="#fbbf24" stroke="#0b1220" strokeWidth="0.4" />
              <circle cx={geom.gs.x} cy={geom.gs.y} r="3.2" fill="none" stroke="rgba(251,191,36,0.35)" strokeWidth="0.3" />
              <text x={geom.gs.x + 2.4} y={geom.gs.y + 1} fontSize="3" fill="rgba(251,191,36,0.95)" fontWeight="700" style={{ fontFamily: "JetBrains Mono, monospace" }}>
                GS
              </text>
            </g>
            {geom.current && (
              <g>
                <circle cx={geom.current.x} cy={geom.current.y} r="3.4" fill="none" stroke="rgba(52,211,153,0.55)" strokeWidth="0.4">
                  <animate attributeName="r" values="3.4;6.2;3.4" dur="2s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.9;0.1;0.9" dur="2s" repeatCount="indefinite" />
                </circle>
                <circle cx={geom.current.x} cy={geom.current.y} r="1.4" fill="#34d399" stroke="#04121a" strokeWidth="0.35" />
              </g>
            )}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2">
            <div className="flex items-start justify-between gap-2">
              <div className="rounded border border-white/10 bg-[#050c1a]/80 px-1.5 py-1 text-[8px] font-bold leading-3 tracking-[0.14em] text-slate-400 backdrop-blur">
                <div className="text-sky-300">N ▲</div>
                <div>GROUND TRACK</div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Pill tone={geom.fixes > 0 ? "ok" : "neutral"} dot>
                  {geom.fixes} FIX{geom.fixes === 1 ? "" : "ES"}
                </Pill>
                <span className="rounded border border-white/10 bg-[#050c1a]/80 px-1.5 py-0.5 mono-num text-[9px] text-slate-300 backdrop-blur">
                  {fmtDistance(geom.meterSpan)} span
                </span>
              </div>
            </div>

            <div className="flex items-end justify-between gap-2">
              <div className="rounded border border-white/10 bg-[#050c1a]/85 px-1.5 py-1 mono-num text-[9px] leading-3 text-slate-200 backdrop-blur">
                {geom.last ? (
                  <>
                    <div>{geom.last.latitude.toFixed(5)}°</div>
                    <div>{geom.last.longitude.toFixed(5)}°</div>
                  </>
                ) : (
                  "—"
                )}
              </div>
              {showAltitudeScale && (
                <div className="flex flex-col items-end gap-0.5 rounded border border-white/10 bg-[#050c1a]/80 px-1.5 py-1 backdrop-blur">
                  {ALT_BUCKETS.slice(0, 4).map((b) => (
                    <span key={b.label} className="flex items-center gap-1 text-[7px] font-semibold tracking-wider text-slate-500">
                      <span className="h-[2px] w-2.5 rounded" style={{ background: b.color }} />
                      {b.label}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
