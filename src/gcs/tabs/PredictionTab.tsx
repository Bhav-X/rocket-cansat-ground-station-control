/**
 * Prediction Tab — Pre-flight, live adaptive, and fallback prediction.
 *
 * Shows deterministic physics prediction derived from Flight Plan:
 *  • Pre-flight trajectory (before launch)
 *  • Live adaptive trajectory (corrected from last live packet)
 *  • Fallback trajectory (continues when telemetry lost)
 *
 * Clearly labels PREDICTED vs MEASURED and explains restoration.
 */
import { useMemo } from "react";
import {
  TrendingUp, Activity, Rocket, Clock3, Gauge, Navigation,
  AlertTriangle, ShieldCheck, MapPinned, Timer, Target,
  Radio, Zap, Info,
} from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import type { TelemetryPacket, FlightPlan, PredictionState, PredictedPoint } from "@/types/telemetry";
import { fmtMissionTime, fmtNum } from "../components";

interface Props {
  prediction: PredictionState;
  flightPlan: FlightPlan;
  packets: TelemetryPacket[];
  latest: TelemetryPacket | null;
  stale: boolean;
  isSim: boolean;
  /** True while a black-box recording is driving the station. */
  recorded?: boolean;
  /** Changes as the packet buffer grows; its array identity may not. */
  revision?: number;
}

function statusMeta(status: PredictionState["status"]) {
  if (status === "ACTIVE") return { label: "ACTIVE — LIVE ADAPTIVE", color: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300", dot: "bg-emerald-400" };
  if (status === "FALLBACK") return { label: "FALLBACK — TELEMETRY LOST", color: "bg-amber-500/15 border-amber-500/30 text-amber-300", dot: "bg-amber-400 animate-pulse" };
  if (status === "READY") return { label: "READY — PRE-FLIGHT", color: "bg-sky-500/15 border-sky-500/30 text-sky-300", dot: "bg-sky-400" };
  if (status === "COMPUTING") return { label: "COMPUTING…", color: "bg-amber-500/10 border-amber-500/20 text-amber-300", dot: "bg-amber-400 animate-pulse" };
  if (status === "ERROR") return { label: "ERROR", color: "bg-red-500/15 border-red-500/30 text-red-300", dot: "bg-red-400" };
  return { label: "IDLE", color: "bg-zinc-800 border-white/10 text-zinc-500", dot: "bg-zinc-500" };
}

function PredictionTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="gcs-panel rounded-md px-2.5 py-2 text-[11px] leading-3 shadow-2xl border border-cyan-400/20 min-w-[180px]">
      <div className="text-[10px] tracking-widest text-cyan-300/80 font-semibold">
        {fmtMissionTime(row.missionTime)} {row.state ? `• ${row.state}` : ""}
      </div>
      <div className="mt-1 space-y-0.5 mono-num">
        {payload.map((pl: any) => (
          <div key={pl.dataKey} className="flex justify-between gap-3">
            <span className="text-zinc-400 uppercase text-[10px]">{pl.name ?? pl.dataKey}</span>
            <span style={{ color: pl.stroke }}>{typeof pl.value === "number" ? pl.value.toFixed(1) : pl.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PredictionTab({ prediction, flightPlan, packets, latest, stale, isSim, recorded = false, revision }: Props) {
  const meta = recorded
    ? { label: "FLIGHT-PLAN FORECAST — RECORDED REPLAY", color: "bg-violet-500/15 border-violet-400/30 text-violet-200", dot: "bg-violet-400" }
    : statusMeta(prediction.status);

  const stats = useMemo(() => {
    const pred = prediction.predicted;
    if (pred.length === 0) return null;
    const apogee = pred.reduce((best, p) => (p.altitude > best.altitude ? p : best), pred[0]);
    const landing = [...pred].reverse().find(p => p.state === "LANDED" || p.state === "RECOVERY") ?? pred[pred.length - 1];
    const maxV = Math.max(...pred.map(p => Math.abs(p.velocity)));
    const maxVPoint = pred.find(p => Math.abs(p.velocity) === maxV);
    const rangeM = (() => {
      const first = pred[0];
      const last = pred[pred.length - 1];
      const dLat = (last.latitude - first.latitude) * 111000;
      const avgLat = (first.latitude + last.latitude) / 2;
      const dLon = (last.longitude - first.longitude) * 111000 * Math.cos(avgLat * Math.PI / 180);
      return Math.sqrt(dLat * dLat + dLon * dLon);
    })();
    return { apogee, landing, maxV, maxVPoint, rangeM, count: pred.length };
  }, [prediction.predicted]);

  // Merge actual + predicted for chart
  const chartData = useMemo(() => {
    // Sample predicted to avoid too many points in chart (every 0.5s is fine, but limit)
    const pred = prediction.predicted;
    if (pred.length === 0 && packets.length === 0) return [];
    // Chart input is strided first: the chart draws ~600 points, so walking a
    // million-packet buffer here would cost a second for no extra detail.
    const actualStride = Math.max(1, Math.ceil(packets.length / 4000));
    const actual =
      actualStride === 1 ? packets : packets.filter((_, i) => i % actualStride === 0 || i === packets.length - 1);
    // Build map by missionTime rounded to 0.1s
    const actualByTime = new Map<number, TelemetryPacket>();
    for (const p of actual) {
      const k = Math.round(p.missionTime * 10) / 10;
      actualByTime.set(k, p);
    }
    // Unified timeline sorted
    const times = new Set<number>();
    for (const p of actual) times.add(Math.round(p.missionTime * 10) / 10);
    for (const p of pred) times.add(Math.round(p.missionTime * 10) / 10);
    const sorted = [...times].sort((a, b) => a - b);
    // Avoid huge array: cap ~600 points by sampling
    const step = sorted.length > 600 ? Math.ceil(sorted.length / 600) : 1;
    const out: Array<Record<string, any>> = [];
    for (let i = 0; i < sorted.length; i += step) {
      const t = sorted[i];
      const actual = actualByTime.get(t);
      const pr = pred.find(p => Math.abs(p.missionTime - t) < 0.35);
      out.push({
        missionTime: t,
        altitudeActual: actual?.altitude ?? null,
        altitudePred: pr?.altitude ?? null,
        velocityActual: actual?.verticalVelocity ?? null,
        velocityPred: pr?.velocity ?? null,
        state: pr?.state ?? actual?.state ?? null,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packets, prediction.predicted, revision]);

  const hasActual = packets.length > 0;
  const hasPred = prediction.predicted.length > 0;

  // Error at apogee if both exist
  const apogeeError = useMemo(() => {
    if (!stats || packets.length < 2) return null;
    let actualApogee = 0;
    for (const p of packets) if (p.altitude > actualApogee) actualApogee = p.altitude;
    const predApogee = stats.apogee.altitude;
    return actualApogee - predApogee;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, packets, revision]);

  return (
    <div className="space-y-3">
      {/* Status header */}
      <div className="gcs-panel rounded-lg px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-9 h-9 rounded-lg flex items-center justify-center border ${meta.color}`}>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-[10px] tracking-[0.16em] font-bold px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${meta.color}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} /> {meta.label}
              </span>
              <span className="text-[10px] mono-num text-zinc-500">
                {hasPred ? `${prediction.predicted.length} points` : "no trajectory"} • {flightPlan.name}
              </span>
            </div>
            <div className="text-[11px] text-zinc-400 mt-1">
              {prediction.status === "FALLBACK" && prediction.fallbackAnchor
                ? `Fallback from PKT ${prediction.fallbackAnchor.packetId} @ ${fmtMissionTime(prediction.fallbackAnchor.missionTime)} • +${prediction.fallbackStartTime ? ((Date.now() - prediction.fallbackStartTime) / 1000).toFixed(1) : "0.0"}s`
                : prediction.lastUpdate
                  ? `Last update ${new Date(prediction.lastUpdate).toLocaleTimeString("en-GB", { hour12: false })}`
                  : "Awaiting flight plan"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <span className={`text-[9px] tracking-widest font-bold px-2 py-1 rounded border ${recorded ? "bg-violet-500/10 border-violet-400/25 text-violet-200" : isSim ? "bg-amber-500/10 border-amber-500/20 text-amber-300" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"}`}>
            {recorded ? "RECORDED — PREDICTED vs LOGGED" : isSim ? "SIM — PREDICTED vs SIMULATED" : "LIVE — PREDICTED vs MEASURED"}
          </span>
          {stale && <span className="text-[10px] tracking-widest font-bold text-[#ff3d57]">● STALE</span>}
        </div>
      </div>

      {/* Provenance while replaying a black-box recording */}
      {recorded && (
        <div className="rounded-lg border border-violet-400/25 bg-violet-500/10 px-4 py-2 flex items-center gap-2">
          <Info className="w-3.5 h-3.5 text-violet-300 shrink-0" />
          <span className="text-[10px] leading-4 tracking-wide text-violet-100/85">
            REPLAYING A RECORDED FLIGHT — THE LOGGED TRACK COMES FROM THE BLACK BOX; THE PREDICTED LINE IS THE SAVED FLIGHT-PLAN
            TRAJECTORY, NOT A LIVE FORECAST.
          </span>
        </div>
      )}

      {/* Fallback banner */}
      {prediction.status === "FALLBACK" && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div>
            <div className="text-[11px] font-bold tracking-widest text-amber-300">TELEMETRY LOST — FALLBACK PREDICTION ACTIVE</div>
            <div className="text-[11px] leading-relaxed text-amber-200/80 mt-1">
              Live packets stopped {prediction.fallbackStartTime ? `${((Date.now() - prediction.fallbackStartTime) / 1000).toFixed(1)}s ago` : ""}. Trajectory continues from last received packet.
              All values labeled <span className="font-bold text-amber-200">PREDICTED</span> until link restores — then recalculates from fresh telemetry (adaptive).
            </div>
          </div>
        </div>
      )}

      {/* Key metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {[
          {
            label: "APOGEE (PRED)",
            value: stats ? `${fmtNum(stats.apogee.altitude, 1)} m` : "—",
            sub: stats ? `${fmtMissionTime(stats.apogee.missionTime)} • ${stats.apogee.state}` : "no prediction",
            icon: Target,
            accent: "text-sky-300",
          },
          {
            label: "TIME TO LANDING",
            value: stats ? fmtMissionTime(stats.landing.missionTime) : "—",
            sub: stats ? `${stats.landing.altitude.toFixed(1)} m • ${stats.landing.state}` : "—",
            icon: Timer,
            accent: "text-emerald-300",
          },
          {
            label: "MAX VELOCITY (PRED)",
            value: stats ? `${fmtNum(stats.maxV, 1)} m/s` : "—",
            sub: stats?.maxVPoint ? `${fmtMissionTime(stats.maxVPoint.missionTime)} • |v|` : "—",
            icon: Gauge,
            accent: "text-amber-300",
          },
          {
            label: "GROUND RANGE (PRED)",
            value: stats ? `${(stats.rangeM).toFixed(0)} m` : "—",
            sub: stats ? `${stats.count} points • ${flightPlan.vehicle.mass} kg` : "—",
            icon: MapPinned,
            accent: "text-violet-300",
          },
        ].map(card => (
          <div key={card.label} className="gcs-panel rounded-lg px-3 py-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/10 flex items-center justify-center shrink-0">
              <card.icon className={`w-4 h-4 ${card.accent}`} />
            </div>
            <div className="min-w-0">
              <div className="text-[9px] tracking-[0.14em] font-semibold text-zinc-500">{card.label}</div>
              <div className={`text-[13px] font-bold mono-num truncate ${card.accent}`}>{card.value}</div>
              <div className="text-[10px] mono-num text-zinc-500 truncate">{card.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Error vs actual */}
      {apogeeError !== null && hasActual && hasPred && (
        <div className="gcs-panel rounded-lg px-4 py-2.5 flex items-center justify-between gap-3">
          <span className="text-[10px] tracking-widest font-bold text-zinc-400 flex items-center gap-1.5">
            <Activity className="w-3 h-3 text-cyan-400" /> PREDICTION ACCURACY
          </span>
          <span className="text-[11px] mono-num">
            <span className="text-zinc-500">Apogee error</span>{" "}
            <span className={`font-bold ${Math.abs(apogeeError) < 15 ? "text-emerald-300" : Math.abs(apogeeError) < 40 ? "text-amber-300" : "text-[#ff3d57]"}`}>
              {apogeeError > 0 ? "+" : ""}{apogeeError.toFixed(1)} m
            </span>
            <span className="text-zinc-600"> • Actual {(stats!.apogee.altitude + apogeeError).toFixed(1)} m vs Pred {stats!.apogee.altitude.toFixed(1)} m</span>
          </span>
        </div>
      )}

      {/* Main chart: Altitude */}
      <div className="gcs-panel rounded-lg overflow-hidden">
        <div className="gcs-panel-header px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200 flex items-center gap-2">
            <TrendingUp className="w-3.5 h-3.5" /> ALTITUDE — PREDICTED vs {isSim ? "SIMULATED" : "MEASURED"}
          </span>
          <span className="text-[10px] mono-num text-zinc-500">
            {hasActual ? `${packets.length} live` : "no live"} • {hasPred ? `${prediction.predicted.length} pred` : "no pred"}
          </span>
        </div>
        <div className="h-[280px] p-2 pr-3 bg-[#060d1e]">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[11px] tracking-widest font-semibold text-zinc-600">
              NO TRAJECTORY DATA — {prediction.status === "COMPUTING" ? "COMPUTING…" : "GENERATE FLIGHT PLAN"}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(85,125,180,0.10)" strokeDasharray="2 4" vertical={false} />
                <XAxis
                  dataKey="missionTime"
                  type="number"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={(v: number) => {
                    const m = Math.floor(v / 60);
                    const s = Math.floor(v % 60);
                    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
                  }}
                  tick={{ fontSize: 9, fill: "#6b7280" }}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                  minTickGap={28}
                />
                <YAxis
                  tick={{ fontSize: 9, fill: "#6b7280" }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                  tickFormatter={v => (typeof v === "number" ? v.toFixed(0) : String(v))}
                />
                <Tooltip content={<PredictionTooltip />} cursor={{ stroke: "rgba(0,229,255,0.25)", strokeWidth: 1, strokeDasharray: "3 3" }} />
                <Legend
                  wrapperStyle={{ fontSize: 10, paddingTop: 6 }}
                  iconType="plainline"
                  formatter={(value: string) => <span style={{ color: value.includes("Pred") ? "#7dd3fc" : "#22d3ee", fontWeight: 700, letterSpacing: "0.08em", fontSize: 10 }}>{value}</span>}
                />
                <Line
                  type="monotone"
                  dataKey="altitudeActual"
                  name={isSim ? "SIMULATED ALT" : "MEASURED ALT"}
                  stroke="#00e5ff"
                  strokeWidth={1.7}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="altitudePred"
                  name="PREDICTED ALT"
                  stroke="#7dd3fc"
                  strokeWidth={1.4}
                  strokeDasharray="6 4"
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
        <div className="px-3 py-1.5 flex items-center gap-3 border-t border-white/5 bg-[#0a1430]/30">
          <span className="flex items-center gap-1.5 text-[9px] tracking-widest font-bold text-cyan-300">
            <span className="w-3 h-1 rounded-full bg-[#00e5ff]" /> {isSim ? "SIMULATED" : "MEASURED"}
          </span>
          <span className="flex items-center gap-1.5 text-[9px] tracking-widest font-bold text-sky-300">
            <span className="w-3 h-1 rounded-full border border-sky-300 border-dashed bg-transparent block" style={{ borderTopWidth: 2, height: 0 }} /> PREDICTED
          </span>
          <span className="ml-auto text-[9px] mono-num text-zinc-500">
            {latest ? `T+ ${latest.missionTime.toFixed(1)}s • ${latest.state}` : "standby"} • {prediction.status === "FALLBACK" ? "FALLBACK" : "ADAPTIVE"}
          </span>
        </div>
      </div>

      {/* Second row: Velocity + Ground track */}
      <div className="grid grid-cols-12 gap-3">
        <div className="col-span-12 lg:col-span-7 gcs-panel rounded-lg overflow-hidden flex flex-col">
          <div className="gcs-panel-header px-4 py-2.5 flex items-center gap-2">
            <Gauge className="w-3.5 h-3.5 text-cyan-200" />
            <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">VELOCITY — PREDICTED vs {isSim ? "SIMULATED" : "MEASURED"}</span>
          </div>
          <div className="h-[220px] p-2 pr-3 bg-[#060d1e] flex-1 min-h-[220px]">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[11px] tracking-widest text-zinc-600">NO DATA</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(85,125,180,0.10)" strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="missionTime" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(v: number) => `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(Math.floor(v % 60)).padStart(2, "0")}`} tick={{ fontSize: 9, fill: "#6b7280" }} axisLine={{ stroke: "rgba(255,255,255,0.08)" }} tickLine={false} minTickGap={28} />
                  <YAxis tick={{ fontSize: 9, fill: "#6b7280" }} axisLine={false} tickLine={false} width={40} />
                  <Tooltip content={<PredictionTooltip />} cursor={{ stroke: "rgba(0,229,255,0.25)", strokeWidth: 1, strokeDasharray: "3 3" }} />
                  <Line type="monotone" dataKey="velocityActual" name={isSim ? "SIM VEL" : "MEAS VEL"} stroke="#00e676" strokeWidth={1.6} dot={false} isAnimationActive={false} connectNulls />
                  <Line type="monotone" dataKey="velocityPred" name="PRED VEL" stroke="#86efac" strokeWidth={1.3} strokeDasharray="6 4" dot={false} isAnimationActive={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="col-span-12 lg:col-span-5 gcs-panel rounded-lg overflow-hidden flex flex-col">
          <div className="gcs-panel-header px-4 py-2.5 flex items-center justify-between">
            <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200 flex items-center gap-2">
              <MapPinned className="w-3.5 h-3.5" /> GROUND TRACK
            </span>
            <span className="text-[9px] tracking-widest font-bold px-1.5 py-0.5 rounded border bg-sky-500/10 border-sky-500/20 text-sky-300">PRED DASHED</span>
          </div>
          <div className="relative bg-[#060d1e] flex-1 min-h-[220px] overflow-hidden">
            <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "linear-gradient(rgba(0,229,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(0,229,255,0.08) 1px, transparent 1px)", backgroundSize: "24px 24px" }} />
            <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
              {(() => {
                const pred = prediction.predicted;
                const recent = packets.slice(-40);
                if (pred.length < 2 && recent.length < 2) return null;
                const allLats = [...recent.map(p => p.latitude), ...pred.map(p => p.latitude)].filter(v => Number.isFinite(v));
                const allLons = [...recent.map(p => p.longitude), ...pred.map(p => p.longitude)].filter(v => Number.isFinite(v));
                if (allLats.length < 2 || allLons.length < 2) return null;
                let minLat = Math.min(...allLats), maxLat = Math.max(...allLats);
                let minLon = Math.min(...allLons), maxLon = Math.max(...allLons);
                const padLat = Math.max(0.0005, (maxLat - minLat) * 0.3);
                const padLon = Math.max(0.0005, (maxLon - minLon) * 0.3);
                minLat -= padLat; maxLat += padLat;
                minLon -= padLon; maxLon += padLon;
                const dLat = maxLat - minLat || 0.001;
                const dLon = maxLon - minLon || 0.001;
                const proj = (lat: number, lon: number) => ({
                  x: ((lon - minLon) / dLon) * 100,
                  y: 100 - ((lat - minLat) / dLat) * 100,
                });
                const predPath = pred.map(p => {
                  const { x, y } = proj(p.latitude, p.longitude);
                  return `${x.toFixed(2)},${y.toFixed(2)}`;
                }).join(" ");
                const actualPath = recent.map(p => {
                  const { x, y } = proj(p.latitude, p.longitude);
                  return `${x.toFixed(2)},${y.toFixed(2)}`;
                }).join(" ");
                const gs = proj(flightPlan.launch.latitude, flightPlan.launch.longitude);
                const lastPred = pred.length ? proj(pred[pred.length - 1].latitude, pred[pred.length - 1].longitude) : null;
                const lastActual = recent.length ? proj(recent[recent.length - 1].latitude, recent[recent.length - 1].longitude) : null;
                return (
                  <>
                    {predPath && <polyline fill="none" stroke="rgba(125,211,252,0.45)" strokeWidth="0.7" strokeDasharray="3 3" points={predPath} />}
                    {actualPath && (
                      <>
                        <polyline fill="none" stroke="rgba(0,229,255,0.18)" strokeWidth="2.4" points={actualPath} />
                        <polyline fill="none" stroke="rgba(0,229,255,0.95)" strokeWidth="0.8" points={actualPath} />
                      </>
                    )}
                    <g>
                      <circle cx={gs.x} cy={gs.y} r="1.7" fill="#ffca28" stroke="white" strokeWidth="0.4" />
                      <text x={gs.x + 2.2} y={gs.y + 1} fontSize="3" fill="rgba(255,202,40,0.95)" fontWeight="700" style={{ fontFamily: "JetBrains Mono, monospace" }}>GS</text>
                    </g>
                    {lastPred && <circle cx={lastPred.x} cy={lastPred.y} r="1.3" fill="none" stroke="rgba(125,211,252,0.9)" strokeWidth="0.6" />}
                    {lastActual && (
                      <g>
                        <circle cx={lastActual.x} cy={lastActual.y} r="4.2" fill="none" stroke="rgba(0,230,118,0.45)" strokeWidth="0.6">
                          <animate attributeName="r" values="4.2;6.5;4.2" dur="1.6s" repeatCount="indefinite" />
                          <animate attributeName="opacity" values="0.9;0.2;0.9" dur="1.6s" repeatCount="indefinite" />
                        </circle>
                        <circle cx={lastActual.x} cy={lastActual.y} r="1.6" fill="#00e676" stroke="white" strokeWidth="0.45" />
                      </g>
                    )}
                  </>
                );
              })()}
            </svg>
            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
              <span className="gcs-panel rounded-md px-2 py-1 text-[10px] mono-num text-white border border-white/10 truncate">
                {latest ? `${latest.latitude.toFixed(4)}° · ${latest.longitude.toFixed(4)}°` : `${flightPlan.launch.latitude.toFixed(4)}° · ${flightPlan.launch.longitude.toFixed(4)}°`}
              </span>
              <span className="hidden sm:inline text-[9px] tracking-widest font-bold text-zinc-500">
                {stats ? `${stats.rangeM.toFixed(0)}m range` : ""}
              </span>
            </div>
          </div>
          <div className="px-3 py-2 border-t border-white/5 bg-[#0a1430]/30 flex items-center gap-3 text-[9px] tracking-widest font-bold">
            <span className="flex items-center gap-1 text-cyan-300"><span className="w-2 h-1 rounded-full bg-cyan-400" /> ACTUAL</span>
            <span className="flex items-center gap-1 text-sky-300"><span className="w-2 h-1 rounded-full bg-sky-300/60" style={{ borderTop: "1.5px dashed rgba(125,211,252,0.9)", height: 0 }} /> PREDICTED</span>
            <span className="ml-auto text-zinc-500 mono-num">GS → LANDING</span>
          </div>
        </div>
      </div>

      {/* Timeline + states */}
      <div className="gcs-panel rounded-lg overflow-hidden">
        <div className="gcs-panel-header px-4 py-2.5 flex items-center gap-2">
          <Clock3 className="w-3.5 h-3.5 text-cyan-200" />
          <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">PREDICTED PHASE TIMELINE</span>
        </div>
        <div className="p-3">
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {(() => {
              const pred = prediction.predicted;
              if (pred.length === 0) return <span className="text-[11px] text-zinc-500">No timeline — prediction not computed.</span>;
              // Group by state
              const groups: Array<{ state: string; start: number; end: number; count: number }> = [];
              let cur: typeof groups[0] | null = null;
              for (const p of pred) {
                if (!cur || cur.state !== p.state) {
                  if (cur) groups.push(cur);
                  cur = { state: p.state, start: p.missionTime, end: p.missionTime, count: 1 };
                } else {
                  cur.end = p.missionTime;
                  cur.count++;
                }
              }
              if (cur) groups.push(cur);
              const total = pred[pred.length - 1].missionTime - pred[0].missionTime || 1;
              return groups.map(g => {
                const w = ((g.end - g.start) / total) * 100;
                const color =
                  g.state === "ASCENT" || g.state === "LAUNCH" ? "bg-sky-500"
                    : g.state === "APOGEE" ? "bg-violet-500"
                      : g.state === "DESCENT" ? "bg-amber-500"
                        : g.state === "LANDED" || g.state === "RECOVERY" ? "bg-emerald-500"
                          : "bg-zinc-600";
                return (
                  <div key={`${g.state}-${g.start}`} className="flex flex-col items-center gap-1" style={{ width: `${Math.max(8, w)}%` }} title={`${g.state} ${g.start.toFixed(1)}s → ${g.end.toFixed(1)}s`}>
                    <div className={`h-2 rounded-full w-full ${color}`} />
                    <span className="text-[8px] tracking-widest font-bold text-zinc-400 whitespace-nowrap">{g.state}</span>
                    <span className="text-[9px] mono-num text-zinc-500">{g.start.toFixed(0)}s</span>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>

      {/* Data source explanation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="gcs-panel rounded-lg px-4 py-3">
          <div className="text-[10px] tracking-widest font-bold text-emerald-300 flex items-center gap-1.5"><Radio className="w-3 h-3" /> LIVE / MEASURED</div>
          <div className="text-[11px] leading-relaxed text-zinc-400 mt-1">Direct sensor values from the vehicle. Labelled <span className="text-emerald-300 font-semibold">LIVE</span>. When healthy, prediction is adaptive — it re-seeds from the last live packet every 2s.</div>
        </div>
        <div className="gcs-panel rounded-lg px-4 py-3">
          <div className="text-[10px] tracking-widest font-bold text-amber-300 flex items-center gap-1.5"><Zap className="w-3 h-3" /> SIMULATED</div>
          <div className="text-[11px] leading-relaxed text-zinc-400 mt-1">Synthetic telemetry from the physics model using the Flight Plan. Labelled <span className="text-amber-300 font-semibold">SIM</span>. Same pipeline as live — graphs and maps behave identically.</div>
        </div>
        <div className="gcs-panel rounded-lg px-4 py-3 border-sky-500/20">
          <div className="text-[10px] tracking-widest font-bold text-sky-300 flex items-center gap-1.5"><TrendingUp className="w-3 h-3" /> PREDICTED</div>
          <div className="text-[11px] leading-relaxed text-zinc-400 mt-1">Deterministic trajectory from Flight Plan. Labelled <span className="text-sky-300 font-semibold">PREDICTED</span>. Fallback continues after loss; restores automatically when link returns — no manual reset.</div>
        </div>
      </div>

      {/* Restoration note */}
      <div className="gcs-panel rounded-lg px-4 py-3 flex gap-3">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <div className="text-[11px] leading-relaxed text-zinc-400">
          <span className="text-zinc-200 font-semibold">Restoration:</span> when telemetry resumes after a dropout, the next packet updates the adaptive prediction and clears <span className="text-amber-300 font-semibold">FALLBACK</span> automatically. Pre-flight prediction (before T+0) is replaced by live-adaptive once the first live packet arrives.
        </div>
      </div>
    </div>
  );
}
