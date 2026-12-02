/**
 * Wind analysis.
 *
 * Direction is rendered three ways — digital compass, time history and a
 * polar rose. Speed is only shown when the connected sensor reports it; a
 * direction-only vane never produces a fabricated m/s value.
 */
import { useMemo, useState } from "react";
import { Compass, Wind, Gauge, BarChart3, Info, Radio, ArrowDownToLine } from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import {
  Panel, Pill, Readout, Stat, TelemetryGraph, fmtMissionTime, fmtNum, fmtUtc,
  filterWindow, type GraphConfig,
} from "@/gcs/components";
import { cardinal } from "@/gcs/telemetryParse";
import { WIND_DIRECTION_GRAPH, WIND_SPEED_GRAPH } from "@/gcs/graphConfigs";
import { maxOf, minOf } from "@/gcs/packetBuffer";
import { exportWindSummaryCsv } from "@/gcs/exportWindSummary";

type WindView = "compass" | "history" | "rose" | "statistics";

const SECTORS = 16;
const SECTOR_LABELS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

function CompassDial({ direction, speed, speedAvailable }: { direction: number; speed: number | null; speedAvailable: boolean }) {
  const ticks = Array.from({ length: 36 }, (_, i) => i * 10);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[300px]">
      <svg viewBox="0 0 200 200" className="h-full w-full">
        <defs>
          <radialGradient id="compass-face" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#0b1a30" />
            <stop offset="75%" stopColor="#071120" />
            <stop offset="100%" stopColor="#050b16" />
          </radialGradient>
        </defs>
        <circle cx="100" cy="100" r="94" fill="url(#compass-face)" stroke="rgba(56,189,248,0.18)" />
        <circle cx="100" cy="100" r="78" fill="none" stroke="rgba(148,163,184,0.10)" strokeDasharray="2 4" />
        <circle cx="100" cy="100" r="52" fill="none" stroke="rgba(148,163,184,0.08)" />
        {ticks.map((deg) => {
          const major = deg % 30 === 0;
          const rad = ((deg - 90) * Math.PI) / 180;
          const r1 = major ? 84 : 88;
          const r2 = 92;
          return (
            <line
              key={deg}
              x1={100 + Math.cos(rad) * r1}
              y1={100 + Math.sin(rad) * r1}
              x2={100 + Math.cos(rad) * r2}
              y2={100 + Math.sin(rad) * r2}
              stroke={major ? "rgba(148,163,184,0.55)" : "rgba(148,163,184,0.22)"}
              strokeWidth={major ? 1.4 : 0.8}
            />
          );
        })}
        {[
          ["N", 0],
          ["E", 90],
          ["S", 180],
          ["W", 270],
        ].map(([label, deg]) => {
          const rad = (((deg as number) - 90) * Math.PI) / 180;
          return (
            <text
              key={label as string}
              x={100 + Math.cos(rad) * 68}
              y={100 + Math.sin(rad) * 68 + 3}
              fontSize="9"
              fontWeight="700"
              textAnchor="middle"
              fill={(deg as number) === 0 ? "#f43f5e" : "#94a3b8"}
              style={{ fontFamily: "JetBrains Mono, monospace" }}
            >
              {label as string}
            </text>
          );
        })}

        {/* Wind arrow — points in the direction the wind is coming FROM */}
        <g transform={`rotate(${direction} 100 100)`}>
          <polygon points="100,32 108,58 100,52 92,58" fill="#22d3ee" opacity="0.95" />
          <line x1="100" y1="52" x2="100" y2="158" stroke="rgba(34,211,238,0.45)" strokeWidth="2.4" strokeLinecap="round" />
          <polygon points="100,168 106,150 94,150" fill="rgba(34,211,238,0.45)" />
        </g>

        <circle cx="100" cy="100" r="20" fill="#04121e" stroke="rgba(34,211,238,0.35)" />
        <text x="100" y="104" fontSize="11" fontWeight="700" textAnchor="middle" fill="#ffffff" style={{ fontFamily: "JetBrains Mono, monospace" }}>
          {Math.round(direction)}°
        </text>
      </svg>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center">
        <div className="rounded border border-white/10 bg-[#050c18]/85 px-2 py-1 text-center backdrop-blur">
          <div className="mono-num text-[13px] font-bold text-cyan-300">{cardinal(direction)}</div>
          <div className="text-[8px] tracking-[0.16em] text-slate-500">WIND FROM</div>
        </div>
      </div>
      {speedAvailable && (
        <div className="pointer-events-none absolute right-0 top-0 rounded border border-violet-400/20 bg-[#0a1024]/85 px-2 py-1 text-right backdrop-blur">
          <div className="mono-num text-[13px] font-bold text-violet-300">{fmtNum(speed ?? 0, 1)}</div>
          <div className="text-[8px] tracking-[0.16em] text-slate-500">M/S</div>
        </div>
      )}
    </div>
  );
}

export default function WindTab() {
  const eng = useTelemetry();
  const { packets, latest, windStats, settings, setSettings, stale } = eng;
  const [view, setView] = useState<WindView>("compass");
  const [windowSec, setWindowSec] = useState(300);

  const windowed = useMemo(() => filterWindow(packets, windowSec), [packets, windowSec, eng.derivedKey]);

  const rose = useMemo(() => {
    const counts = new Array(SECTORS).fill(0);
    const speedSum = new Array(SECTORS).fill(0);
    const speedCount = new Array(SECTORS).fill(0);
    let speedMax = 0;
    for (const p of packets) {
      if (typeof p.windDirection !== "number" || !Number.isFinite(p.windDirection)) continue;
      const idx = Math.round((((p.windDirection % 360) + 360) % 360) / 22.5) % SECTORS;
      counts[idx]++;
      if (typeof p.windSpeed === "number" && Number.isFinite(p.windSpeed)) {
        speedSum[idx] += p.windSpeed;
        speedCount[idx]++;
        speedMax = Math.max(speedMax, p.windSpeed);
      }
    }
    const max = Math.max(1, ...counts);
    const dominant = counts.indexOf(max);
    return { counts, speedSum, speedCount, max, dominant, speedMax };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packets, eng.derivedKey]);

  const speedAvailable = windStats.speedAvailable;
  const available = windStats.available;
  const derived = eng.sessionSummary?.descentWind ?? null;

  const directionChart: GraphConfig = WIND_DIRECTION_GRAPH;
  const speedChart: GraphConfig = WIND_SPEED_GRAPH;

  const roseGeometry = (r: number, a: number) => ({ x: 100 + Math.cos(a) * r, y: 100 + Math.sin(a) * r });
  const wedge = (idx: number, radius: number) => {
    const mid = (idx * 22.5 - 90) * (Math.PI / 180);
    const half = (22.5 / 2) * (Math.PI / 180) * 0.82;
    const a0 = mid - half;
    const a1 = mid + half;
    const p0 = roseGeometry(radius, a0);
    const p1 = roseGeometry(radius, a1);
    return `M100,100 L${p0.x.toFixed(2)},${p0.y.toFixed(2)} A${radius},${radius} 0 0 1 ${p1.x.toFixed(2)},${p1.y.toFixed(2)} Z`;
  };

  // Circular statistics
  const stats = useMemo(() => {
    const dirs = packets.map((p) => p.windDirection).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const speeds = packets.map((p) => p.windSpeed).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (dirs.length === 0) return null;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const R = Math.hypot(
      dirs.reduce((a, d) => a + Math.sin(toRad(d)), 0) / dirs.length,
      dirs.reduce((a, d) => a + Math.cos(toRad(d)), 0) / dirs.length,
    );
    return {
      samples: dirs.length,
      mean: windStats.avgDirection ?? 0,
      variability: Math.sqrt(Math.max(0, -2 * Math.log(Math.max(R, 1e-6)))) * (180 / Math.PI),
      min: minOf(dirs),
      max: maxOf(dirs),
      speedSamples: speeds.length,
      avgSpeed: speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : null,
      maxSpeed: speeds.length ? maxOf(speeds) : null,
      minSpeed: speeds.length ? minOf(speeds) : null,
      gustRatio: speeds.length && speeds.reduce((a, b) => a + b, 0) > 0 ? maxOf(speeds) / (speeds.reduce((a, b) => a + b, 0) / speeds.length) : null,
    };
  }, [packets, windStats.avgDirection, eng.derivedKey]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={available ? (stale ? "warn" : "ok") : "neutral"} dot>
          {available ? (stale ? "WIND SENSOR STALE" : "WIND SENSOR ONLINE") : "NO WIND SENSOR DETECTED"}
        </Pill>
        <Pill tone={speedAvailable ? "info" : "neutral"}>{speedAvailable ? "ANEMOMETER PRESENT" : "DIRECTION ONLY"}</Pill>
        <span className="text-[10px] tracking-widest text-slate-500">
          {available ? `${windStats.samples.toLocaleString()} DIRECTION SAMPLES · LAST ${latest ? fmtMissionTime(latest.missionTime) : "—"}` : "Wind values appear only when wind_direction / wind_speed are published"}
        </span>
        <div className="ml-auto flex items-center gap-1 rounded border border-white/10 bg-[#0b1428] p-0.5">
          {(["compass", "history", "rose", "statistics"] as WindView[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-2.5 py-1 rounded text-[10px] font-bold tracking-widest uppercase ${view === v ? "bg-cyan-400 text-[#04121a]" : "text-slate-400 hover:text-white"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <Panel
        title="Derived Wind — Descent Drift"
        icon={Wind}
        dense
        right={
          <div className="flex items-center gap-1.5">
            <Pill tone="neutral">DERIVED — NOT MEASURED</Pill>
            {derived && (
              <button
                onClick={() =>
                  exportWindSummaryCsv(
                    derived,
                    settings.missionName,
                    eng.playback ? "recorded playback" : eng.isSim ? "simulation" : "live telemetry",
                  )
                }
                className="flex h-6 items-center gap-1 rounded border border-white/10 bg-white/5 px-2 text-[9px] font-bold tracking-widest text-slate-300 hover:bg-white/10"
              >
                <ArrowDownToLine className="h-3 w-3" /> CSV
              </button>
            )}
          </div>
        }
      >
        <div className="p-3">
          {derived ? (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Stat label="Wind from" value={derived.fromDirection.toFixed(0)} unit="°" size="sm" tone="info" sub={cardinal(derived.fromDirection)} />
                <Stat label="Drift toward" value={derived.driftDirection.toFixed(0)} unit="°" size="sm" />
                <Stat label="Mean speed" value={derived.speed.toFixed(2)} unit="m/s" size="sm" tone="info" />
                <Stat label="Drift" value={derived.driftM.toFixed(0)} unit="m" size="sm" />
                <Stat label="Descent" value={derived.durationSec.toFixed(0)} unit="s" size="sm" tone="muted" />
                <Stat label="Fixes" value={derived.fixes} size="sm" tone="muted" />
              </div>
              <p className="mt-2 text-[10px] leading-4 text-slate-500">
                Least-squares fit of the GPS descent fixes (≥4 satellites, first 5 s after apogee skipped). This is the depth-averaged wind
                under the canopy, not a vane reading — the two answer different questions. Direction is the bearing the wind comes <em>from</em>:
                drifting toward {derived.driftDirection.toFixed(0)}° implies wind from {derived.fromDirection.toFixed(0)}°.
              </p>
            </>
          ) : (
            <p className="text-[11px] leading-5 text-slate-500">
              Needs a completed descent: at least 10 GPS fixes with 4+ satellites spanning 8 s or more between apogee and landing. Nothing is ever
              estimated from the vehicle's yaw.
            </p>
          )}
        </div>
      </Panel>

      {!available && (
        <Panel title="Wind Sensor Not Connected" icon={Info}>
          <div className="grid grid-cols-1 gap-4 p-3 lg:grid-cols-2">
            <div className="space-y-2 text-[11px] leading-5 text-slate-400">
              <p>
                No packet in the current buffer carries <span className="mono-num text-slate-200">windDirection</span> or{" "}
                <span className="mono-num text-slate-200">wind_direction</span>. The compass, history, rose and statistics stay empty on purpose —
                a wind direction is never estimated from the CanSat's yaw, which would be a fabricated measurement.
              </p>
              <p className="text-slate-500">
                Publish the vane reading from the ground station, for example{" "}
                <span className="mono-num text-slate-300">{`{"windDirection": 225, "windSpeed": 3.4}`}</span> or the serial line{" "}
                <span className="mono-num text-slate-300">wind_dir=225,wind_mps=3.4</span>. Web Serial and WebSocket both accept it.
              </p>
              <p className="text-slate-500">
                A vane that reports only direction is fully supported: speed widgets stay hidden instead of showing an estimate.
              </p>
            </div>
            <div className="rounded border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">What appears once the vane is fitted</div>
              <ul className="mt-2 space-y-1.5">
                {[
                  "Live compass with the bearing the wind comes from",
                  "Direction history and circular-mean statistics (no arithmetic degree averaging)",
                  "16-sector polar wind rose",
                  "Speed, mean, max and gust ratio — only if windSpeed is published",
                ].map((t) => (
                  <li key={t} className="flex gap-2 text-[10px] leading-4 text-slate-400">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-cyan-400/70" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => eng.setActiveTab("system")}
                className="mt-3 flex h-7 items-center gap-1.5 rounded border border-cyan-400/25 bg-cyan-500/10 px-2.5 text-[9px] font-bold tracking-[0.12em] text-cyan-200 hover:bg-cyan-500/20"
              >
                <Radio className="h-3 w-3" /> OPEN LINK CONFIGURATION
              </button>
            </div>
          </div>
        </Panel>
      )}

      {available && (
        <>
          <div className="grid grid-cols-12 gap-2.5">
            <Panel className="col-span-12 lg:col-span-4" title="Digital Compass" icon={Compass} dense
              right={<Pill tone="info">{windStats.samples} SAMPLES</Pill>}>
              <div className="p-3">
                <CompassDial direction={windStats.direction} speed={windStats.speed} speedAvailable={speedAvailable} />
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-2.5">
                  <Stat label="Direction" value={windStats.direction.toFixed(0)} unit="°" size="sm" tone="info" />
                  <Stat label="Cardinal" value={windStats.cardinal} size="sm" mono={false} />
                  <Stat label="Mean" value={windStats.avgDirection !== null ? `${windStats.avgDirection.toFixed(0)}°` : "—"} size="sm" tone="muted" />
                </div>
                <div className="mt-2 flex items-center justify-between rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
                  <span className="text-[9px] tracking-widest text-slate-500">SENSOR LABEL</span>
                  <input
                    value={settings.windConfig.label}
                    onChange={(e) => setSettings({ ...settings, windConfig: { ...settings.windConfig, label: e.target.value } })}
                    className="w-32 rounded border border-white/10 bg-[#040a16] px-1.5 py-0.5 text-right mono-num text-[10px] text-slate-200 focus:border-sky-400/40 focus:outline-none"
                  />
                </div>
              </div>
            </Panel>

            <Panel className="col-span-12 lg:col-span-8" title={view === "statistics" ? "Wind Statistics" : view === "rose" ? "Wind Rose" : view === "history" ? "Wind History" : "Direction & Speed"} icon={view === "rose" ? BarChart3 : view === "statistics" ? Gauge : Wind} dense
              right={
                <div className="flex items-center gap-1">
                  {([60, 300, 600, -1] as const).map((w) => (
                    <button key={w} onClick={() => setWindowSec(w)} className={`px-1.5 py-0.5 rounded text-[9px] mono-num font-semibold ${windowSec === w ? "bg-white text-[#0a1430]" : "text-slate-400 hover:text-white"}`}>
                      {w === -1 ? "ALL" : w >= 60 ? `${w / 60}M` : `${w}S`}
                    </button>
                  ))}
                </div>
              }>
              <div className="p-2">
                {view === "compass" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <TelemetryGraph config={directionChart} data={windowed} height={240} />
                    {speedAvailable ? (
                      <TelemetryGraph config={speedChart} data={windowed} height={240} />
                    ) : (
                      <div className="flex flex-col items-center justify-center rounded border border-white/[0.06] bg-white/[0.015] px-4 py-8 text-center" style={{ minHeight: 240 }}>
                        <Wind className="w-5 h-5 text-slate-600" />
                        <div className="mt-2 text-[10px] tracking-[0.18em] font-bold text-slate-500">SPEED CHANNEL UNAVAILABLE</div>
                        <p className="mt-1 max-w-[260px] text-[10px] leading-4 text-slate-600">
                          This vane reports direction only. Publish <span className="mono-num text-slate-400">windSpeed</span> to unlock speed graphs,
                          averages and gusts.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {view === "history" && (
                  <div className="space-y-2">
                    <TelemetryGraph config={directionChart} data={windowed} height={220} />
                    {speedAvailable && <TelemetryGraph config={speedChart} data={windowed} height={180} />}
                    <div className="rounded border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                      <Readout
                        rows={[
                          { k: "Window", v: windowSec === -1 ? "Full session" : `${windowSec}s`, tone: "text-slate-300" },
                          { k: "Samples in window", v: windowed.length.toLocaleString(), tone: "text-slate-300" },
                          { k: "Latest direction", v: `${windStats.direction.toFixed(0)}° ${windStats.cardinal}`, tone: "text-cyan-300" },
                          { k: "Latest speed", v: speedAvailable ? `${fmtNum(windStats.speed, 1)} m/s` : "not reported", tone: speedAvailable ? "text-violet-300" : "text-slate-500" },
                        ]}
                      />
                    </div>
                  </div>
                )}

                {view === "rose" && (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                    <div className="relative">
                      <svg viewBox="0 0 200 200" className="mx-auto w-full max-w-[360px]">
                        {[0.25, 0.5, 0.75, 1].map((f) => (
                          <circle key={f} cx="100" cy="100" r={20 + f * 70} fill="none" stroke="rgba(148,163,184,0.12)" strokeDasharray="2 4" />
                        ))}
                        {Array.from({ length: SECTORS }, (_, i) => {
                          const angle = (i * 22.5 - 90) * (Math.PI / 180);
                          const p = roseGeometry(92, angle);
                          return (
                            <line key={i} x1="100" y1="100" x2={p.x} y2={p.y} stroke="rgba(148,163,184,0.08)" strokeWidth="0.6" />
                          );
                        })}
                        {rose.counts.map((count, i) => {
                          if (count === 0) return null;
                          const radius = 20 + (count / rose.max) * 70;
                          const avgSpeed = rose.speedCount[i] ? rose.speedSum[i] / rose.speedCount[i] : null;
                          const color = avgSpeed === null ? "#22d3ee" : avgSpeed > 8 ? "#a78bfa" : avgSpeed > 4 ? "#38bdf8" : "#22d3ee";
                          return (
                            <path key={i} d={wedge(i, radius)} fill={color} fillOpacity={0.28 + 0.5 * (count / rose.max)} stroke={color} strokeOpacity="0.7" strokeWidth="0.8">
                              <title>{`${SECTOR_LABELS[i]} · ${count} samples${avgSpeed !== null ? ` · avg ${avgSpeed.toFixed(1)} m/s` : ""}`}</title>
                            </path>
                          );
                        })}
                        {SECTOR_LABELS.map((label, i) => {
                          if (i % 2 !== 0) return null;
                          const angle = (i * 22.5 - 90) * (Math.PI / 180);
                          const p = roseGeometry(96, angle);
                          return (
                            <text key={label} x={p.x} y={p.y + 2.5} fontSize="7" fontWeight="700" textAnchor="middle" fill="#94a3b8" style={{ fontFamily: "JetBrains Mono, monospace" }}>
                              {label}
                            </text>
                          );
                        })}
                        <circle cx="100" cy="100" r="2" fill="#22d3ee" />
                      </svg>
                      <div className="mt-1 text-center text-[9px] tracking-widest text-slate-500">
                        RADIUS = SAMPLE COUNT · MAX {rose.max} · DOMINANT {SECTOR_LABELS[rose.dominant]}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        <Stat label="Dominant" value={SECTOR_LABELS[rose.dominant]} size="md" mono={false} tone="info" sub={`${rose.counts[rose.dominant]} samples`} />
                        <Stat label="Sectors used" value={`${rose.counts.filter((c) => c > 0).length}/${SECTORS}`} size="md" />
                        <Stat label="Samples" value={rose.counts.reduce((a, b) => a + b, 0).toLocaleString()} size="md" tone="muted" />
                      </div>
                      <div className="rounded border border-white/[0.06] bg-white/[0.02] p-2">
                        <div className="mb-1 text-[9px] font-bold tracking-[0.16em] text-slate-500">SECTOR DISTRIBUTION</div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                          {SECTOR_LABELS.map((label, i) =>
                            rose.counts[i] === 0 ? null : (
                              <div key={label} className="flex items-center gap-2 py-0.5">
                                <span className="w-8 mono-num text-[9px] text-slate-400">{label}</span>
                                <div className="h-1.5 flex-1 rounded-full bg-white/[0.05] overflow-hidden">
                                  <div className="h-full rounded-full bg-cyan-400/70" style={{ width: `${(rose.counts[i] / rose.max) * 100}%` }} />
                                </div>
                                <span className="w-6 text-right mono-num text-[9px] text-slate-500">{rose.counts[i]}</span>
                              </div>
                            ),
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {view === "statistics" && stats && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                      <Stat label="Circular mean" value={`${stats.mean.toFixed(0)}°`} unit={cardinal(stats.mean)} size="lg" tone="info" sub="vector average" mono={false} />
                      <Stat label="Variability" value={`${stats.variability.toFixed(0)}°`} size="lg" tone={stats.variability > 60 ? "warn" : "default"} sub="circular σ" />
                      <Stat label="Recorded range" value={`${stats.min.toFixed(0)}–${stats.max.toFixed(0)}°`} size="md" tone="muted" sub="raw min / max" />
                      <Stat label="Samples" value={stats.samples.toLocaleString()} size="md" sub={`${formatSince(latest?.timestamp)}`} />
                    </div>
                    {speedAvailable ? (
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                        <Stat label="Mean speed" value={fmtNum(stats.avgSpeed, 2)} unit="m/s" size="lg" tone="info" />
                        <Stat label="Maximum" value={fmtNum(stats.maxSpeed, 2)} unit="m/s" size="lg" tone="crit" />
                        <Stat label="Minimum" value={fmtNum(stats.minSpeed, 2)} unit="m/s" size="lg" tone="ok" />
                        <Stat label="Gust ratio" value={stats.gustRatio !== null ? `${stats.gustRatio.toFixed(2)}×` : "—"} size="lg" tone="muted" sub="max / mean" />
                      </div>
                    ) : (
                      <div className="flex items-start gap-2 rounded border border-amber-400/20 bg-amber-500/[0.06] px-3 py-2">
                        <Info className="mt-0.5 w-4 h-4 shrink-0 text-amber-300" />
                        <div className="text-[10px] leading-4 text-amber-100/80">
                          <span className="font-bold tracking-widest">DIRECTION-ONLY SENSOR.</span> Speed, gust and average-speed statistics are
                          intentionally omitted. Add an anemometer channel (<span className="mono-num">windSpeed</span>) and they appear automatically.
                        </div>
                      </div>
                    )}
                    <div className="rounded border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                      <Readout
                        rows={[
                          { k: "Sensor", v: settings.windConfig.label || "Wind vane", tone: "text-slate-300" },
                          { k: "Capability", v: speedAvailable ? "Direction + speed" : "Direction only", tone: speedAvailable ? "text-violet-300" : "text-amber-300" },
                          { k: "Last update", v: latest?.timestamp ? `${fmtUtc(latest.timestamp)} UTC` : "no timestamp in log" },
                          { k: "Direction convention", v: "Meteorological — wind FROM bearing", tone: "text-slate-400" },
                        ]}
                      />
                    </div>
                    <div className="flex items-center gap-1.5 text-[9px] tracking-widest text-slate-600">
                      <ArrowDownToLine className="w-3 h-3" /> ALL VALUES DERIVED FROM RECEIVED PACKETS — NO INTERPOLATION
                    </div>
                  </div>
                )}
              </div>
            </Panel>
          </div>

          <Panel title="What the sensor is reporting" icon={Radio} dense>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 p-2">
              {[
                { k: "DIRECTION", v: `${windStats.direction.toFixed(0)}°`, s: windStats.cardinal },
                { k: "MEAN DIR", v: windStats.avgDirection !== null ? `${windStats.avgDirection.toFixed(0)}°` : "—", s: "circular" },
                { k: "SPEED", v: speedAvailable ? `${fmtNum(windStats.speed, 1)} m/s` : "—", s: speedAvailable ? "anemometer" : "not fitted" },
                { k: "AVG SPEED", v: windStats.avgSpeed !== null ? `${windStats.avgSpeed.toFixed(1)} m/s` : "—", s: "session" },
                { k: "MAX SPEED", v: windStats.maxSpeed !== null ? `${windStats.maxSpeed.toFixed(1)} m/s` : "—", s: "session" },
                { k: "SAMPLES", v: windStats.samples.toLocaleString(), s: "direction fixes" },
              ].map((x) => (
                <div key={x.k} className="rounded border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
                  <div className="text-[8px] font-semibold tracking-[0.14em] text-slate-500">{x.k}</div>
                  <div className="mono-num mt-0.5 text-[13px] font-bold text-white">{x.v}</div>
                  <div className="text-[8px] tracking-wider text-slate-600">{x.s}</div>
                </div>
              ))}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}

function formatSince(ts?: number) {
  if (!ts) return "no timestamp";
  const s = Math.max(0, (Date.now() - ts) / 1000);
  return s < 1 ? "just now" : `${s.toFixed(0)}s ago`;
}
