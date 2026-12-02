/**
 * Shared mission-control UI kit and chart primitives.
 *
 * Everything here is presentation only — no data is generated here. Charts
 * render exactly the packets passed in, with explicit units and provenance.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import type { MissionState, PhaseSegment, SensorStatus, TelemetryPacket } from "@/types/telemetry";
import { STATE_COLORS } from "@/types/telemetry";

/* ────────────────────────────── formatting ───────────────────────────── */

export function fmtMissionTime(s: number) {
  if (!Number.isFinite(s)) return "T+ 00:00:00";
  const sign = s < 0 ? "−" : "+";
  const abs = Math.abs(s);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const sec = Math.floor(abs % 60);
  return `T${sign} ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function fmtClock(s: number) {
  if (!Number.isFinite(s)) return "00:00";
  const m = Math.floor(Math.abs(s) / 60);
  const sec = Math.floor(Math.abs(s) % 60);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function fmtNum(v: number | undefined | null, dec = 1) {
  if (v === undefined || v === null || Number.isNaN(v)) return "—";
  return v.toFixed(dec);
}

export function fmtUtc(ts: number | undefined) {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString("en-GB", { hour12: false });
}

export function fmtUtcMs(ts: number | undefined) {
  if (!ts) return "—";
  return `${new Date(ts).toLocaleTimeString("en-GB", { hour12: false })}.${String(ts % 1000).padStart(3, "0")}`;
}

export function stateColor(s?: MissionState | string) {
  return STATE_COLORS[s ?? "STANDBY"] ?? "#94a3b8";
}

export function dataSourceBadge(ds?: string) {
  if (ds === "LIVE") return { text: "LIVE", color: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300", long: "LIVE TELEMETRY" };
  if (ds === "SIMULATED") return { text: "SIM", color: "bg-amber-500/15 border-amber-500/30 text-amber-300", long: "SIMULATED — SYNTHETIC DATA" };
  if (ds === "PREDICTED") return { text: "PRED", color: "bg-sky-500/15 border-sky-500/30 text-sky-300", long: "PREDICTED — MODEL OUTPUT" };
  if (ds === "RECORDED") return { text: "REC", color: "bg-violet-500/15 border-violet-500/30 text-violet-300", long: "RECORDED FLIGHT — PLAYBACK" };
  return { text: "—", color: "bg-zinc-800 border-white/10 text-zinc-500", long: "NO DATA SOURCE" };
}

/* ─────────────────────────────── layout ──────────────────────────────── */

export function Panel({
  title,
  icon: Icon,
  right,
  children,
  className = "",
  bodyClassName = "",
  accent,
  dense,
}: {
  title?: string;
  icon?: React.ComponentType<{ className?: string }>;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  accent?: string;
  dense?: boolean;
}) {
  return (
    <section className={`gcs-panel rounded-lg overflow-hidden flex flex-col min-w-0 ${className}`}>
      {title && (
        <header className="gcs-panel-header px-3 py-2 flex items-center gap-2 shrink-0">
          {Icon && <Icon className={`w-3.5 h-3.5 ${accent ?? "text-sky-300/80"}`} />}
          <h2 className="text-[10px] tracking-[0.16em] font-bold text-slate-200/90 uppercase">{title}</h2>
          {right !== undefined && <div className="ml-auto flex items-center gap-1.5">{right}</div>}
        </header>
      )}
      <div className={`${dense ? "" : "p-3"} flex-1 min-h-0 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Pill({
  children,
  tone = "neutral",
  dot,
  className = "",
}: {
  children: ReactNode;
  tone?: "neutral" | "ok" | "warn" | "crit" | "info" | "record";
  dot?: boolean;
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "bg-white/[0.04] border-white/10 text-slate-300",
    ok: "bg-emerald-500/10 border-emerald-500/30 text-emerald-300",
    warn: "bg-amber-500/10 border-amber-500/30 text-amber-300",
    crit: "bg-rose-500/10 border-rose-500/30 text-rose-300",
    info: "bg-sky-500/10 border-sky-500/30 text-sky-300",
    record: "bg-violet-500/10 border-violet-500/30 text-violet-300",
  };
  const dots: Record<string, string> = {
    neutral: "bg-slate-400",
    ok: "bg-emerald-400",
    warn: "bg-amber-400",
    crit: "bg-rose-400",
    info: "bg-sky-400",
    record: "bg-violet-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] uppercase whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {/* Static dot: animating opacity on a shadowed dot repaints its glow every
          frame, which cost more than a third of the frame budget on software
          rasterisers. The colour already encodes state. */}
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${dots[tone]}`} />}
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  unit,
  sub,
  tone = "default",
  size = "md",
  icon: Icon,
  mono = true,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  tone?: "default" | "ok" | "warn" | "crit" | "info" | "muted";
  size?: "sm" | "md" | "lg" | "xl";
  icon?: React.ComponentType<{ className?: string }>;
  mono?: boolean;
}) {
  const sizes = {
    sm: "text-[15px]",
    md: "text-[19px]",
    lg: "text-[26px]",
    xl: "text-[34px]",
  } as const;
  const tones = {
    default: "text-white",
    ok: "text-emerald-300",
    warn: "text-amber-300",
    crit: "text-rose-300",
    info: "text-sky-300",
    muted: "text-slate-400",
  } as const;
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">
        {Icon && <Icon className="w-3 h-3 shrink-0" />}
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1 flex items-baseline gap-1.5 min-w-0">
        <span className={`${mono ? "mono-num" : ""} ${sizes[size]} leading-none font-bold tracking-tight ${tones[tone]} truncate`}>
          {value}
        </span>
        {unit && <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">{unit}</span>}
      </div>
      {sub !== undefined && <div className="mt-1 text-[10px] leading-none text-slate-500 truncate">{sub}</div>}
    </div>
  );
}

export function Meter({
  value,
  max = 100,
  color = "#38bdf8",
  height = 4,
  warnAt,
  critAt,
}: {
  value: number;
  max?: number;
  color?: string;
  height?: number;
  warnAt?: number;
  critAt?: number;
}) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  const col = critAt !== undefined && value <= critAt ? "#f43f5e" : warnAt !== undefined && value <= warnAt ? "#fbbf24" : color;
  return (
    <div className="w-full rounded-full bg-white/[0.06] overflow-hidden" style={{ height }}>
      <div
        className="h-full rounded-full transition-all duration-500 ease-out"
        style={{ width: `${pct}%`, background: col, boxShadow: `0 0 8px ${col}55` }}
      />
    </div>
  );
}

/** Lightweight inline sparkline (no chart library — cheap enough for 10 Hz updates). */
export function Sparkline({
  values,
  color = "#38bdf8",
  height = 34,
  fill = true,
  strokeWidth = 1.4,
}: {
  values: number[];
  color?: string;
  height?: number;
  fill?: boolean;
  strokeWidth?: number;
}) {
  const path = useMemo(() => {
    if (values.length < 2) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min;
    const flat = span < 1e-9;
    const range = flat ? 1 : span;
    const step = 100 / (values.length - 1);
    let d = "";
    values.forEach((v, i) => {
      const x = i * step;
      // A constant series sits on the mid-line instead of collapsing to the floor.
      const y = flat ? 15 : 30 - ((v - min) / range) * 26 - 2;
      d += `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    });
    return { d, area: `${d}L100,30L0,30Z`, flat };
  }, [values]);

  if (!path) {
    return (
      <div className="flex items-center justify-center text-[9px] tracking-[0.2em] text-slate-600" style={{ height }}>
        NO SAMPLES
      </div>
    );
  }

  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="w-full" style={{ height }} aria-hidden>
      <defs>
        <linearGradient id={`spark-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill && !path.flat && <path d={path.area} fill={`url(#spark-${color.replace("#", "")})`} />}
      <path d={path.d} fill="none" stroke={color} strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function PhaseTimeline({
  segments,
  currentTime,
  total,
  compact = false,
}: {
  segments: PhaseSegment[];
  currentTime?: number;
  total: number;
  compact?: boolean;
}) {
  if (segments.length === 0 || total <= 0) {
    return (
      <div className="flex items-center justify-center py-3 text-[9px] tracking-[0.2em] text-slate-600">
        PHASE TIMELINE AWAITING TELEMETRY
      </div>
    );
  }
  return (
    <div>
      <div className={`relative flex w-full overflow-hidden rounded ${compact ? "h-2" : "h-3"}`}>
        {segments.map((s, i) => {
          const w = ((s.end - s.start) / total) * 100;
          return (
            <div
              key={`${s.state}-${i}`}
              className="h-full transition-all duration-500"
              style={{
                width: `${Math.max(0.4, w)}%`,
                background: STATE_COLORS[s.state] ?? "#64748b",
                opacity: 0.82,
              }}
              title={`${s.state} · ${fmtClock(s.start)} → ${fmtClock(s.end)}`}
            />
          );
        })}
        {currentTime !== undefined && (
          <div
            className="absolute top-0 h-full w-px bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]"
            style={{ left: `${Math.max(0, Math.min(100, ((currentTime - (segments[0]?.start ?? 0)) / total) * 100))}%` }}
          />
        )}
      </div>
      {!compact && (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {segments.map((s, i) => (
            <span key={`lbl-${s.state}-${i}`} className="flex items-center gap-1 text-[9px] font-semibold tracking-wider text-slate-400">
              <span className="w-2 h-1.5 rounded-sm" style={{ background: STATE_COLORS[s.state] ?? "#64748b" }} />
              {s.state}
              <span className="mono-num text-slate-600">{fmtClock(s.start)}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function SensorRow({ sensors }: { sensors: SensorStatus[] }) {
  const tone = (s: SensorStatus["state"]) =>
    s === "OK" ? "ok" : s === "WARN" ? "warn" : s === "STALE" ? "warn" : s === "ERROR" ? "crit" : "neutral";
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {sensors.map((s) => (
        <div key={s.id} className="flex items-center gap-2 rounded border border-white/[0.05] bg-white/[0.02] px-2 py-1.5 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              s.state === "OK"
                ? "bg-emerald-400"
                : s.state === "WARN"
                  ? "bg-amber-400"
                  : s.state === "ERROR"
                    ? "bg-rose-400 animate-pulse"
                    : "bg-slate-600"
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold tracking-wide text-slate-300 truncate">{s.label}</div>
            <div className="text-[9px] tracking-wider text-slate-500 truncate">{s.detail}</div>
          </div>
          <Pill tone={tone(s.state)}>{s.state === "ABSENT" ? "—" : s.state}</Pill>
        </div>
      ))}
    </div>
  );
}

/* ─────────────────────────────── charts ──────────────────────────────── */

export type TimeWindow = 30 | 60 | 300 | 600 | -1;

export interface GraphSeries {
  k: string;
  color: string;
  name: string;
  dash?: boolean;
  unit?: string;
}

export interface GraphConfig {
  title: string;
  unit: string;
  keys: GraphSeries[];
  /** Optional fixed Y domain, e.g. [0, 360] for wind direction. */
  domain?: [number, number] | null;
  /** Y-axis ticks formatter override. */
  ticks?: number[];
  yMin?: number;
  yMax?: number;
  /** Show 0-360 compass labels on the Y axis (wind direction). */
  compass?: boolean;
  /** Reference lines drawn across the chart. */
  refs?: Array<{ y: number; label?: string; color?: string }>;
}

/** Filter by mission time relative to the newest packet (works for playback too). */
export function filterWindow(packets: TelemetryPacket[], windowSec: number): TelemetryPacket[] {
  if (windowSec === -1 || packets.length === 0) return packets;
  const end = packets[packets.length - 1].missionTime;
  const start = end - windowSec;
  // Packets are monotonic in mission time for recordings and live sessions.
  let lo = 0;
  let hi = packets.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (packets[mid].missionTime < start) lo = mid + 1;
    else hi = mid;
  }
  return packets.slice(lo);
}

/** Stride-sample long series so charts stay responsive at 10 Hz for minutes. */
export function sampleSeries<T>(data: T[], maxPoints = 700): T[] {
  if (data.length <= maxPoints) return data;
  const step = Math.ceil(data.length / maxPoints);
  const out: T[] = [];
  for (let i = 0; i < data.length; i += step) out.push(data[i]);
  const last = data[data.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

function SeriesTooltip({ active, payload, label, config }: any) {
  if (!active || !payload || payload.length === 0) return null;
  const row: any = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="gcs-panel rounded-md px-2.5 py-2 text-[11px] shadow-2xl border border-sky-400/20 min-w-[168px]">
      <div className="flex items-center justify-between gap-3 text-[9px] tracking-[0.14em] text-sky-300/80 font-semibold">
        <span>{fmtMissionTime(row.missionTime ?? label)}</span>
        {row.state && <span className="text-slate-500">{row.state}</span>}
      </div>
      <div className="mt-1.5 space-y-1 mono-num">
        {payload.map((pl: any) => {
          const series: GraphSeries | undefined = config.keys.find((k: GraphSeries) => k.k === pl.dataKey);
          const v = typeof pl.value === "number" ? pl.value : Number(pl.value);
          return (
            <div key={pl.dataKey} className="flex items-center gap-2">
              <span className="w-2 h-[2px] rounded" style={{ background: pl.color ?? series?.color }} />
              <span className="text-[10px] uppercase tracking-wider text-slate-400 flex-1 truncate">{series?.name ?? pl.dataKey}</span>
              <span className="text-white font-bold">
                {Number.isFinite(v) ? v.toFixed(Math.abs(v) >= 100 ? 0 : 2) : "—"}
                <span className="ml-0.5 text-[9px] font-normal text-slate-500">{series?.unit ?? config.unit}</span>
              </span>
            </div>
          );
        })}
      </div>
      {row.timestamp && (
        <div className="mt-1.5 border-t border-white/5 pt-1 text-[9px] tracking-wider text-slate-500">
          {fmtUtcMs(row.timestamp)} UTC · PKT {row.packetId ?? "—"}
        </div>
      )}
    </div>
  );
}

export function TelemetryGraph({
  config,
  data,
  height = 168,
  zoomable = true,
  showLegend = true,
  maxPoints = 700,
  windowStart,
}: {
  config: GraphConfig;
  data: TelemetryPacket[];
  height?: number;
  zoomable?: boolean;
  showLegend?: boolean;
  maxPoints?: number;
  windowStart?: number;
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<{ x: number; domain: [number, number] } | null>(null);

  const sampled = useMemo(() => sampleSeries(data, maxPoints), [data, maxPoints]);
  const fullStart = sampled.length ? sampled[0].missionTime : 0;
  const fullEnd = sampled.length ? sampled[sampled.length - 1].missionTime : 1;

  const visibleKeys = config.keys.filter((k) => !hidden.has(k.k));
  const lastRow: any = data.length ? data[data.length - 1] : null;
  const current = visibleKeys
    .map((k) => {
      const v = lastRow?.[k.k];
      return typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(Math.abs(v) >= 100 ? 0 : 1)}` : null;
    })
    .filter(Boolean)
    .join(" / ");

  // Reset zoom when the underlying range shrinks out of view.
  useEffect(() => {
    if (zoom && (zoom[1] <= fullStart || zoom[0] >= fullEnd)) setZoom(null);
  }, [fullStart, fullEnd, zoom]);

  // Wheel zoom (native listener so preventDefault works).
  useEffect(() => {
    const el = areaRef.current;
    if (!el || !zoomable) return;
    const onWheel = (e: WheelEvent) => {
      if (!sampled.length) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const [s0, e0] = zoom ?? [fullStart, fullEnd];
      const span = e0 - s0 || 1;
      const factor = e.deltaY > 0 ? 1.3 : 1 / 1.3;
      const anchor = s0 + span * ratio;
      let ns = anchor - (anchor - s0) * factor;
      let ne = anchor + (e0 - anchor) * factor;
      ns = Math.max(fullStart, ns);
      ne = Math.min(fullEnd, ne);
      if (ne - ns < 0.25) return;
      setZoom([ns, ne]);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomable, zoom, fullStart, fullEnd, sampled.length]);

  // Drag to pan when zoomed.
  useEffect(() => {
    if (!zoomable) return;
    const onMove = (e: MouseEvent) => {
      const pan = panRef.current;
      const el = areaRef.current;
      if (!pan || !el) return;
      const rect = el.getBoundingClientRect();
      const dt = ((pan.x - e.clientX) / rect.width) * (pan.domain[1] - pan.domain[0]);
      const span = pan.domain[1] - pan.domain[0];
      let ns = pan.domain[0] + dt;
      let ne = pan.domain[1] + dt;
      if (ns < fullStart) {
        ns = fullStart;
        ne = fullStart + span;
      }
      if (ne > fullEnd) {
        ne = fullEnd;
        ns = fullEnd - span;
      }
      setZoom([ns, ne]);
    };
    const onUp = () => {
      panRef.current = null;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [zoomable, fullStart, fullEnd]);

  const domain: [number | string, number | string] = zoom ? [zoom[0], zoom[1]] : ["dataMin", "dataMax"];

  return (
    <div className="gcs-panel rounded-lg overflow-hidden flex flex-col" style={{ height }}>
      <div className="gcs-panel-header px-3 py-1.5 flex items-center gap-2 shrink-0">
        <span className="text-[10px] tracking-[0.14em] font-bold text-slate-200/90 uppercase truncate">{config.title}</span>
        <span className="ml-auto mono-num text-[11px] font-bold text-white whitespace-nowrap">
          {current || "—"} <span className="text-[9px] font-normal tracking-wider text-slate-500">{config.unit}</span>
        </span>
        {zoom && (
          <button
            onClick={() => setZoom(null)}
            className="rounded border border-sky-400/30 bg-sky-500/10 px-1 py-0.5 text-[8px] font-bold tracking-widest text-sky-300 hover:bg-sky-500/20"
            title="Reset zoom (double-click chart)"
          >
            FIT
          </button>
        )}
      </div>
      <div
        ref={areaRef}
        className="flex-1 min-h-0 py-1 pr-2 pl-0.5"
        style={{ cursor: zoom ? "grab" : "crosshair" }}
        onMouseDown={(e) => {
          if (!zoom) return;
          panRef.current = { x: e.clientX, domain: zoom };
        }}
        onDoubleClick={() => setZoom(null)}
      >
        {sampled.length < 2 ? (
          <div className="h-full flex flex-col items-center justify-center gap-1 text-slate-600">
            <span className="text-[9px] tracking-[0.24em]">AWAITING SAMPLES</span>
            <span className="text-[8px] tracking-widest text-slate-700">{config.title} · {config.unit}</span>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sampled} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(125,165,215,0.10)" strokeDasharray="2 4" vertical={false} />
              <XAxis
                dataKey="missionTime"
                type="number"
                domain={domain}
                allowDataOverflow
                tickFormatter={(v: number) => fmtClock(v)}
                tick={{ fontSize: 9, fill: "#64748b" }}
                axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                tickLine={false}
                minTickGap={26}
                height={16}
              />
              <YAxis
                tick={{ fontSize: 9, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
                width={38}
                domain={config.domain ?? [config.yMin ?? "auto", config.yMax ?? "auto"]}
                ticks={config.ticks}
                tickFormatter={(v) =>
                  config.compass
                    ? ["N", "E", "S", "W"].includes(
                        (() => {
                          const d = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
                          return d[Math.round((((v as number) % 360) + 360) % 360 / 22.5) % 16];
                        })(),
                      )
                      ? ["N", "E", "S", "W"][Math.round((((v as number) + 360) % 360) / 90) % 4]
                      : String(v)
                    : typeof v === "number"
                      ? Math.abs(v) >= 100
                        ? v.toFixed(0)
                        : v.toFixed(1)
                      : String(v)
                }
              />
              <Tooltip content={<SeriesTooltip config={config} />} isAnimationActive={false} cursor={{ stroke: "rgba(56,189,248,0.25)", strokeWidth: 1, strokeDasharray: "3 3" }} />
              {config.refs?.map((r) => (
                <ReferenceLine key={`ref-${r.y}`} y={r.y} stroke={r.color ?? "rgba(148,163,184,0.25)"} strokeDasharray="4 4" />
              ))}
              {windowStart !== undefined && windowStart > fullStart && (
                <ReferenceLine x={windowStart} stroke="rgba(148,163,184,0.18)" strokeDasharray="3 3" />
              )}
              {visibleKeys.map((k) => (
                <Line
                  key={k.k}
                  type="monotone"
                  dataKey={k.k}
                  stroke={k.color}
                  strokeWidth={k.dash ? 1.1 : 1.6}
                  dot={false}
                  isAnimationActive={false}
                  strokeDasharray={k.dash ? "5 3" : undefined}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      {showLegend && (
        <div className="px-2 py-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-white/5 bg-[#081026]/60 shrink-0">
          {config.keys.map((k) => {
            const off = hidden.has(k.k);
            return (
              <button
                key={k.k}
                onClick={() =>
                  setHidden((prev) => {
                    const next = new Set(prev);
                    if (next.has(k.k)) next.delete(k.k);
                    else if (next.size < config.keys.length - 1) next.add(k.k);
                    return next;
                  })
                }
                className={`flex items-center gap-1 text-[8px] font-bold tracking-[0.1em] uppercase transition ${off ? "opacity-35" : "opacity-100"}`}
                title={`Toggle ${k.name}`}
              >
                <span className="w-2.5 h-[2px] rounded" style={{ background: k.color, opacity: k.dash ? 0.6 : 1 }} />
                <span style={{ color: off ? "#64748b" : k.color }}>{k.name}</span>
              </button>
            );
          })}
          <span className="ml-auto text-[8px] mono-num text-slate-600 whitespace-nowrap">
            {zoomable ? "SCROLL ZOOM · DRAG PAN" : `${data.length} PTS`}
          </span>
        </div>
      )}
    </div>
  );
}

/** Two-column key/value readout used in diagnostics panels. */
export function Readout({ rows }: { rows: Array<{ k: string; v: ReactNode; tone?: string }> }) {
  return (
    <div className="mono-num text-[11px]">
      {rows.map((r) => (
        <div key={r.k} className="flex items-center justify-between gap-3 border-b border-white/[0.04] py-1 last:border-0">
          <span className="text-[9px] tracking-[0.12em] text-slate-500 uppercase">{r.k}</span>
          <span className={`text-right ${r.tone ?? "text-slate-200"}`}>{r.v}</span>
        </div>
      ))}
    </div>
  );
}
