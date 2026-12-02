/**
 * Air-quality concentration by altitude.
 *
 * Two honest views of the same measured samples:
 *   • PROFILE — equal altitude bands with n / mean / median / min / max / σ,
 *     plus the flight track coloured by concentration.
 *   • 3D — every sample placed at east / north / altitude on a fixed isometric
 *     projection. Nothing is interpolated between samples: if the vehicle never
 *     flew through a region, that region is empty, because it is.
 */
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Flame, Route, Table, Box, Crosshair } from "lucide-react";
import type { TelemetryPacket } from "@/types/telemetry";
import { buildAltitudeProfile, type TrackPoint } from "./altitudeProfile";
import { Panel, Pill, Stat, fmtMissionTime } from "./components";

interface Props {
  packets: TelemetryPacket[];
  channelId: string;
  channelName: string;
  unit: string;
  revision?: number;
  mode: "profile" | "3d";
}

/** Blue (clean) → red (high) scale shared by the track and the 3D points. */
function valueColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  return `hsl(${210 - 210 * clamped}, 85%, 55%)`;
}

function fmt(v: number | null, digits = 1): string {
  return v === null || !Number.isFinite(v) ? "—" : v.toFixed(digits);
}

export default function AirQualityProfile({ packets, channelId, channelName, unit, revision, mode }: Props) {
  const profile = useMemo(
    () => buildAltitudeProfile(packets, channelId, channelName, unit),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [packets, channelId, channelName, unit, revision],
  );
  const [selected, setSelected] = useState<number | null>(null);

  const chartData = useMemo(
    () =>
      profile.bands.map((b) => ({
        alt: Math.round(b.midM),
        ascent: b.ascent.mean === null ? null : Number(b.ascent.mean.toFixed(2)),
        descent: b.descent.mean === null ? null : Number(b.descent.mean.toFixed(2)),
      })),
    [profile],
  );

  if (!profile.available) {
    return (
      <Panel title="Concentration Profile" icon={Flame} dense>
        <div className="p-5 text-center">
          <div className="text-[10px] font-bold tracking-[0.2em] text-slate-500">PROFILE UNAVAILABLE</div>
          <p className="mx-auto mt-2 max-w-[520px] text-[11px] leading-5 text-slate-500">
            {profile.reason ?? "Nothing to profile yet."} Bands are built from the selected channel's own readings
            against barometric height above the pad, so the flight has to climb and the sensor has to report.
          </p>
        </div>
      </Panel>
    );
  }

  const selectedPoint: TrackPoint | null =
    selected !== null && profile.track[selected] ? profile.track[selected] : null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone="info" dot>{channelName.toUpperCase()} · {unit}</Pill>
        <Pill tone="neutral">DERIVED FROM MEASUREMENTS — NOT A MODEL</Pill>
        <span className="text-[10px] tracking-widest text-slate-500">
          {profile.bandCount} EQUAL BANDS · 0–{Math.round(profile.apogeeAgl)} M AGL · {profile.ascentSamples.toLocaleString()} ASCENT / {profile.descentSamples.toLocaleString()} DESCENT SAMPLES
        </span>
      </div>

      {mode === "profile" ? (
        <>
          <div className="grid grid-cols-12 gap-2.5">
            <Panel className="col-span-12 lg:col-span-7" title="Mean concentration by altitude band" icon={Flame} dense
              right={<Pill tone="info">{fmt(profile.maxValue)} {unit} MAX</Pill>}>
              <div className="h-[300px] p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="rgba(125,165,215,0.10)" strokeDasharray="2 4" />
                    <XAxis dataKey="alt" tick={{ fontSize: 9, fill: "#64748b" }} unit=" m" />
                    <YAxis tick={{ fontSize: 9, fill: "#64748b" }} width={44} />
                    <Tooltip
                      contentStyle={{ background: "#0b1428", border: "1px solid rgba(255,255,255,0.1)", fontSize: 11 }}
                      formatter={(v: number | string) => [`${v} ${unit}`, ""]}
                      labelFormatter={(l) => `≈ ${l} m AGL`}
                    />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Line type="monotone" dataKey="ascent" name="Ascent" stroke="#38bdf8" strokeWidth={2} dot={{ r: 2 }} connectNulls />
                    <Line type="monotone" dataKey="descent" name="Descent" stroke="#fb923c" strokeWidth={2} dot={{ r: 2 }} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="border-t border-white/[0.06] px-3 py-2 text-[10px] leading-4 text-slate-500">
                Ascent and descent are kept apart on purpose: sensor response lag and canopy descent through a layer
                both show up as a gap between the two curves instead of being averaged away.
              </p>
            </Panel>

            <Panel className="col-span-12 lg:col-span-5" title="Flight track coloured by concentration" icon={Route} dense
              right={<Pill tone="neutral">{profile.track.length} FIXES</Pill>}>
              <div className="p-2">
                <TrackPlot profile={profile} />
              </div>
              <div className="flex items-center justify-between border-t border-white/[0.06] px-3 py-1.5 text-[9px] tracking-widest text-slate-500">
                <span>LOW · 0 {unit}</span>
                <span className="h-1.5 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${valueColor(0)}, ${valueColor(0.5)}, ${valueColor(1)})` }} />
                <span>HIGH · {fmt(profile.maxValue)} {unit}</span>
              </div>
            </Panel>
          </div>

          <Panel title="Band statistics" icon={Table} dense
            right={<span className="text-[8px] tracking-widest text-slate-500">n = SAMPLES IN BAND · σ = STANDARD DEVIATION</span>}>
            <div className="max-h-[320px] overflow-auto custom-scrollbar">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-[#0b1428]">
                  <tr className="text-[9px] font-bold uppercase tracking-[0.1em] text-slate-500">
                    <th className="px-3 py-1.5">Band</th>
                    <th className="px-2 py-1.5 text-right">n ↑</th>
                    <th className="px-2 py-1.5 text-right">Mean ↑</th>
                    <th className="px-2 py-1.5 text-right">Median ↑</th>
                    <th className="px-2 py-1.5 text-right">Min / Max ↑</th>
                    <th className="px-2 py-1.5 text-right">σ ↑</th>
                    <th className="px-2 py-1.5 text-right">n ↓</th>
                    <th className="px-2 py-1.5 text-right">Mean ↓</th>
                    <th className="px-2 py-1.5 text-right">Min / Max ↓</th>
                    <th className="px-3 py-1.5 text-right">σ ↓</th>
                  </tr>
                </thead>
                <tbody className="mono-num text-[10px]">
                  {[...profile.bands].reverse().map((b) => (
                    <tr key={b.index} className="border-t border-white/[0.04] hover:bg-white/[0.02]">
                      <td className="px-3 py-1.5 text-slate-300">{Math.round(b.fromM)}–{Math.round(b.toM)} m</td>
                      <td className="px-2 py-1.5 text-right text-slate-400">{b.ascent.n}</td>
                      <td className="px-2 py-1.5 text-right font-bold text-sky-300">{fmt(b.ascent.mean)}</td>
                      <td className="px-2 py-1.5 text-right text-slate-300">{fmt(b.ascent.median)}</td>
                      <td className="px-2 py-1.5 text-right text-slate-400">{fmt(b.ascent.min)} / {fmt(b.ascent.max)}</td>
                      <td className="px-2 py-1.5 text-right text-slate-500">{fmt(b.ascent.sigma, 2)}</td>
                      <td className="px-2 py-1.5 text-right text-slate-400">{b.descent.n}</td>
                      <td className="px-2 py-1.5 text-right font-bold text-orange-300">{fmt(b.descent.mean)}</td>
                      <td className="px-2 py-1.5 text-right text-slate-400">{fmt(b.descent.min)} / {fmt(b.descent.max)}</td>
                      <td className="px-3 py-1.5 text-right text-slate-500">{fmt(b.descent.sigma, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-white/[0.06] px-3 py-2 text-[10px] leading-4 text-slate-500">
              A band with a low <span className="mono-num">n</span> or a large σ is a weak estimate — the table shows it
              rather than smoothing it away. Units are the channel's own ({unit}); no calibration is applied here beyond
              the per-channel setting.
            </p>
          </Panel>
        </>
      ) : (
        <div className="grid grid-cols-12 gap-2.5">
          <Panel className="col-span-12 lg:col-span-8" title="3D sample cloud (fixed axes)" icon={Box} dense
            right={<Pill tone="neutral">{profile.track.length} SAMPLES · E / N / ALT</Pill>}>
            <div className="p-2">
              <Scatter3D profile={profile} selected={selected} onSelect={setSelected} />
            </div>
            <p className="border-t border-white/[0.06] px-3 py-2 text-[10px] leading-4 text-slate-500">
              Click any sample for its altitude, reading and position. Points are the measurements themselves — regions
              the vehicle never flew through are left empty instead of interpolated.
            </p>
          </Panel>

          <div className="col-span-12 space-y-2.5 lg:col-span-4">
            <Panel title={selectedPoint ? "Selected sample" : "Sample detail"} icon={Crosshair} dense>
              <div className="p-3">
                {selectedPoint ? (
                  <>
                    <div className="flex items-end gap-1.5">
                      <span className="mono-num text-[34px] font-bold leading-none text-white">{selectedPoint.value.toFixed(1)}</span>
                      <span className="pb-1 text-[11px] font-semibold uppercase tracking-widest text-slate-500">{unit}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Stat label="Altitude AGL" value={selectedPoint.altitudeAgl.toFixed(0)} unit="m" size="sm" tone="info" />
                      <Stat label="Mission time" value={fmtMissionTime(selectedPoint.missionTime)} size="sm" />
                      <Stat label="Latitude" value={selectedPoint.latitude.toFixed(5)} size="sm" tone="muted" />
                      <Stat label="Longitude" value={selectedPoint.longitude.toFixed(5)} size="sm" tone="muted" />
                    </div>
                    <button
                      onClick={() => setSelected(null)}
                      className="mt-3 h-7 w-full rounded border border-white/10 bg-white/5 text-[9px] font-bold tracking-[0.14em] text-slate-300 hover:bg-white/10"
                    >
                      CLEAR SELECTION
                    </button>
                  </>
                ) : (
                  <p className="text-[11px] leading-5 text-slate-500">
                    Pick a point in the cloud to see the reading at that altitude. The cloud uses east / north
                    displacement from the pad and height above ground, so a drift under canopy shows as horizontal spread
                    and the profile shows as vertical structure.
                  </p>
                )}
              </div>
            </Panel>

            <Panel title="Band means" icon={Table} dense>
              <div className="max-h-[260px] overflow-auto custom-scrollbar">
                <table className="w-full text-left">
                  <thead className="sticky top-0 bg-[#0b1428]">
                    <tr className="text-[9px] font-bold uppercase tracking-[0.1em] text-slate-500">
                      <th className="px-3 py-1.5">Altitude</th>
                      <th className="px-2 py-1.5 text-right">↑ mean</th>
                      <th className="px-3 py-1.5 text-right">↓ mean</th>
                    </tr>
                  </thead>
                  <tbody className="mono-num text-[10px]">
                    {[...profile.bands].reverse().map((b) => (
                      <tr key={b.index} className="border-t border-white/[0.04]">
                        <td className="px-3 py-1 text-slate-300">{Math.round(b.fromM)}–{Math.round(b.toM)} m</td>
                        <td className="px-2 py-1 text-right text-sky-300">{fmt(b.ascent.mean)}</td>
                        <td className="px-3 py-1 text-right text-orange-300">{fmt(b.descent.mean)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Track coloured by concentration ───────────────────────────── */

function TrackPlot({ profile }: { profile: ReturnType<typeof buildAltitudeProfile> }) {
  const geom = useMemo(() => {
    const pts = profile.track;
    if (pts.length < 2) return null;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const p of pts) {
      if (p.latitude < minLat) minLat = p.latitude;
      if (p.latitude > maxLat) maxLat = p.latitude;
      if (p.longitude < minLon) minLon = p.longitude;
      if (p.longitude > maxLon) maxLon = p.longitude;
    }
    const spanLat = Math.max(maxLat - minLat, 1e-5);
    const spanLon = Math.max(maxLon - minLon, 1e-5);
    const project = (lat: number, lon: number) => ({
      x: ((lon - minLon) / spanLon) * 96 + 2,
      y: 98 - ((lat - minLat) / spanLat) * 96,
    });
    const max = profile.maxValue || 1;
    const segments: Array<{ points: string; color: string }> = [];
    let path = "";
    let color = valueColor(pts[0].value / max);
    for (let i = 1; i < pts.length; i++) {
      const a = project(pts[i - 1].latitude, pts[i - 1].longitude);
      const b = project(pts[i].latitude, pts[i].longitude);
      const nextColor = valueColor(pts[i].value / max);
      if (nextColor !== color) {
        if (path) segments.push({ points: path, color });
        path = `${a.x.toFixed(2)},${a.y.toFixed(2)} `;
        color = nextColor;
      }
      path += `${b.x.toFixed(2)},${b.y.toFixed(2)} `;
    }
    if (path) segments.push({ points: path, color });
    return { segments, project, pts };
  }, [profile]);

  if (!geom) {
    return <div className="py-10 text-center text-[10px] tracking-widest text-slate-600">NOT ENOUGH GPS FIXES</div>;
  }

  return (
    <svg viewBox="0 0 100 100" className="h-[240px] w-full">
      <rect x="0" y="0" width="100" height="100" fill="#060d1e" />
      {geom.segments.map((s, i) => (
        <polyline key={i} points={s.points} fill="none" stroke={s.color} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {(() => {
        const last = geom.pts[geom.pts.length - 1];
        const p = geom.project(last.latitude, last.longitude);
        return <circle cx={p.x} cy={p.y} r="2" fill="#fff" stroke="#0b1428" strokeWidth="0.8" />;
      })()}
    </svg>
  );
}

/* ─── Fixed-axis isometric scatter ──────────────────────────────── */

function Scatter3D({
  profile,
  selected,
  onSelect,
}: {
  profile: ReturnType<typeof buildAltitudeProfile>;
  selected: number | null;
  onSelect: (i: number | null) => void;
}) {
  const geom = useMemo(() => {
    const pts = profile.track;
    if (pts.length === 0) return null;
    const lat0 = pts[0].latitude;
    const lon0 = pts[0].longitude;
    const mPerLat = 111320;
    const mPerLon = 111320 * Math.cos((lat0 * Math.PI) / 180);
    const raw = pts.map((p) => ({
      east: (p.longitude - lon0) * mPerLon,
      north: (p.latitude - lat0) * mPerLat,
      alt: p.altitudeAgl,
      point: p,
    }));
    let minE = Infinity;
    let maxE = -Infinity;
    let minN = Infinity;
    let maxN = -Infinity;
    let maxAlt = 1;
    for (const r of raw) {
      if (r.east < minE) minE = r.east;
      if (r.east > maxE) maxE = r.east;
      if (r.north < minN) minN = r.north;
      if (r.north > maxN) maxN = r.north;
      if (r.alt > maxAlt) maxAlt = r.alt;
    }
    const spanE = Math.max(maxE - minE, 20);
    const spanN = Math.max(maxN - minN, 20);

    // Fixed isometric view: no rotation, three labelled axes.
    const px = (u: number, v: number) => 120 + (u - v) * 82;
    const py = (u: number, v: number, w: number) => 220 + (u + v) * 46 - w * 150;
    const project = (r: { east: number; north: number; alt: number }) =>
      ({
        x: px((r.east - minE) / spanE, (r.north - minN) / spanN),
        y: py((r.east - minE) / spanE, (r.north - minN) / spanN, r.alt / maxAlt),
      });

    const maxValue = profile.maxValue || 1;
    const points = raw.map((r) => ({ ...r, ...project(r) }));
    const axes = {
      origin: { x: px(0, 0), y: py(0, 0, 0) },
      east: { x: px(1, 0), y: py(1, 0, 0) },
      north: { x: px(0, 1), y: py(0, 1, 0) },
      alt: { x: px(0, 0), y: py(0, 0, 1) },
    };
    return { points, axes, maxValue };
  }, [profile]);

  if (!geom) {
    return <div className="py-10 text-center text-[10px] tracking-widest text-slate-600">NO SAMPLES TO PLACE</div>;
  }

  const { points, axes, maxValue } = geom;

  return (
    <svg viewBox="0 0 300 260" className="h-[320px] w-full">
      <rect x="0" y="0" width="300" height="260" fill="#060d1e" />
      {/* ground plane */}
      <polygon
        points={`${axes.origin.x},${axes.origin.y} ${axes.east.x},${axes.east.y} ${axes.east.x + (axes.north.x - axes.origin.x)},${axes.east.y + (axes.north.y - axes.origin.y)} ${axes.north.x},${axes.north.y}`}
        fill="rgba(56,189,248,0.05)"
        stroke="rgba(148,163,184,0.25)"
        strokeWidth="0.6"
      />
      {/* axes */}
      <line x1={axes.origin.x} y1={axes.origin.y} x2={axes.east.x} y2={axes.east.y} stroke="#38bdf8" strokeWidth="0.9" />
      <line x1={axes.origin.x} y1={axes.origin.y} x2={axes.north.x} y2={axes.north.y} stroke="#22d3ee" strokeWidth="0.9" />
      <line x1={axes.origin.x} y1={axes.origin.y} x2={axes.alt.x} y2={axes.alt.y} stroke="#a78bfa" strokeWidth="0.9" />
      <text x={axes.east.x + 4} y={axes.east.y + 4} fontSize="7" fill="#38bdf8">E</text>
      <text x={axes.north.x - 8} y={axes.north.y + 6} fontSize="7" fill="#22d3ee">N</text>
      <text x={axes.alt.x - 4} y={axes.alt.y - 4} fontSize="7" fill="#a78bfa">ALT</text>
      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={selected === i ? 4 : 2.2}
          fill={valueColor(p.point.value / maxValue)}
          stroke={selected === i ? "#fff" : "none"}
          strokeWidth="0.8"
          opacity={selected === null || selected === i ? 0.95 : 0.5}
          style={{ cursor: "pointer" }}
          onClick={() => onSelect(selected === i ? null : i)}
        >
          <title>{`${p.point.value.toFixed(1)} ${profile.unit} · ${Math.round(p.alt)} m AGL · ${fmtMissionTime(p.point.missionTime)}`}</title>
        </circle>
      ))}
      <text x="6" y="12" fontSize="7" fill="#64748b">FIXED ISOMETRIC VIEW · {points.length} SAMPLES</text>
    </svg>
  );
}

