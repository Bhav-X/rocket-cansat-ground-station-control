/**
 * Shared helpers and chart components used across tabs.
 */
import { useMemo, useRef, useCallback } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import type { TelemetryPacket } from "@/types/telemetry";

export function fmtMissionTime(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return `T+ ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function fmtNum(v: number | undefined, dec = 1) {
  if (v === undefined || v === null || Number.isNaN(v)) return "—";
  return v.toFixed(dec);
}

export function stateColor(s: string) {
  if (s === "LAUNCH" || s === "ASCENT") return "text-[#00e5ff]";
  if (s === "APOGEE") return "text-[#a78bfa]";
  if (s === "DESCENT") return "text-[#ffca28]";
  if (s === "LANDED" || s === "RECOVERY") return "text-[#00e676]";
  if (s === "LINK_LOST") return "text-[#ff3d57]";
  return "text-zinc-400";
}

export function dataSourceBadge(ds?: string) {
  if (ds === "LIVE") return { text: "LIVE", color: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300" };
  if (ds === "SIMULATED") return { text: "SIM", color: "bg-amber-500/15 border-amber-500/30 text-amber-300" };
  if (ds === "PREDICTED") return { text: "PRED", color: "bg-sky-500/15 border-sky-500/30 text-sky-300" };
  return { text: "—", color: "bg-zinc-800 border-white/10 text-zinc-500" };
}

export type TimeWindow = 30 | 60 | 300 | 600 | -1;

export function ChartTooltip({ active, payload }: any) {
  if (!active || !payload || payload.length === 0) return null;
  const p: TelemetryPacket = payload[0]?.payload;
  if (!p) return null;
  return (
    <div className="gcs-panel rounded-md px-2.5 py-2 text-[11px] leading-3 shadow-2xl border border-cyan-400/20 min-w-[150px]">
      <div className="text-[10px] tracking-widest text-cyan-300/80 font-semibold">
        {fmtMissionTime(p.missionTime)} • PKT {p.packetId}
      </div>
      <div className="mt-1 space-y-0.5 mono-num">
        {payload.map((pl: any) => (
          <div key={pl.dataKey} className="flex justify-between gap-3">
            <span className="text-zinc-400 uppercase text-[10px]">{pl.dataKey}</span>
            <span style={{ color: pl.stroke }}>{pl.value}</span>
          </div>
        ))}
      </div>
      <div className="text-[10px] text-zinc-500 mt-1">
        {new Date(p.timestamp).toLocaleTimeString("en-GB", { hour12: false })}.{String(p.timestamp % 1000).padStart(3, "0")}
      </div>
    </div>
  );
}

export function TelemetryTile({
  label, value, unit, dec = 2, subValue, subLabel,
  status, stale, trend, icon: Icon, accent,
}: {
  label: string; value: number | undefined; unit: string; dec?: number;
  subValue?: string; subLabel?: string; status?: "ok" | "warn" | "crit";
  stale?: boolean; trend?: number; icon: any; accent?: string;
}) {
  const isNoData = value === undefined || value === null || Number.isNaN(value);
  return (
    <div className="gcs-panel rounded-[8px] overflow-hidden flex flex-col min-h-[96px] relative">
      <div className="flex items-center justify-between px-3 pt-2.5 pb-1.5 gcs-panel-header">
        <span className="text-[10px] tracking-[0.14em] font-semibold text-cyan-200/70 flex items-center gap-1.5">
          <Icon className="w-3 h-3 text-cyan-400/70" /> {label}
        </span>
        <span className={`w-1.5 h-1.5 rounded-full ${stale ? "bg-zinc-600" : status === "crit" ? "bg-[#ff3d57] shadow-[0_0_8px_rgba(255,61,87,0.6)]" : status === "warn" ? "bg-[#ffca28] shadow-[0_0_8px_rgba(255,202,40,0.5)]" : "bg-[#00e676] shadow-[0_0_8px_rgba(0,230,118,0.6)]"} ${!stale && status === "ok" ? "animate-pulse" : ""}`} />
      </div>
      <div className="px-3 py-2 flex-1 flex flex-col justify-center">
        <div className="flex items-baseline gap-1.5">
          <span className={`mono-num text-[22px] leading-none font-bold tracking-tight ${stale ? "text-zinc-500" : isNoData ? "text-zinc-600" : "text-white"} ${accent ?? ""}`}>
            {stale ? fmtNum(value, dec) : isNoData ? "—" : fmtNum(value, dec)}
          </span>
          <span className="text-[11px] font-semibold tracking-widest text-zinc-400">{unit}</span>
          {trend !== undefined && !stale && !isNoData && (
            <span className={`ml-1 text-[11px] mono-num font-medium ${trend > 0.05 ? "text-[#00e676]" : trend < -0.05 ? "text-[#ff3d57]" : "text-zinc-500"}`}>
              {trend > 0 ? "▲" : trend < 0 ? "▼" : "—"} {Math.abs(trend).toFixed(2)}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between mt-1.5">
          <span className={`text-[10px] tracking-widest font-medium ${stale ? "text-[#ffca28]" : "text-zinc-500"}`}>
            {stale ? "STALE — NO UPDATE" : subValue ? `${subLabel ?? ""} ${subValue}` : "NOMINAL"}
          </span>
        </div>
      </div>
      <div className={`h-[2px] w-full ${stale ? "bg-zinc-700" : status === "crit" ? "bg-[#ff3d57]" : status === "warn" ? "bg-[#ffca28]" : "bg-[#00e5ff]/60"}`} />
    </div>
  );
}

export interface GraphConfig {
  title: string;
  unit: string;
  keys: Array<{ k: string; color: string; name: string }>;
  domain?: [number, number] | undefined;
}

export function TelemetryGraph({
  config, data, height = 168, isHovered,
}: {
  config: GraphConfig; data: TelemetryPacket[]; height?: number; isHovered?: boolean;
}) {
  const curVals = config.keys.map(k => data.length > 0 ? (data[data.length - 1] as any)[k.k] : undefined).filter(v => v !== undefined);
  const curStr = curVals.length ? curVals.map(v => fmtNum(v as number, 1)).join(" / ") : "—";

  return (
    <div className="gcs-panel rounded-lg overflow-hidden flex flex-col" style={{ height }}>
      <div className="gcs-panel-header px-3 py-2 flex items-center justify-between shrink-0">
        <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200/80">{config.title}</span>
        <span className="mono-num text-[11px] font-bold text-white">{curStr} <span className="text-[10px] text-zinc-500 font-normal">{config.unit}</span></span>
      </div>
      <div className="flex-1 min-h-0 p-1 pr-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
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
              tick={{ fontSize: 9, fill: isHovered ? "#a5f3fc" : "#6b7280" }}
              axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis
              tick={{ fontSize: 9, fill: "#6b7280" }}
              axisLine={false}
              tickLine={false}
              width={36}
              domain={config.domain as any}
              tickFormatter={(v) => (typeof v === "number" ? (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)) : String(v))}
            />
            <Tooltip content={<ChartTooltip />} isAnimationActive={false} cursor={{ stroke: "rgba(0,229,255,0.25)", strokeWidth: 1, strokeDasharray: "3 3" }} />
            {config.keys.map((k) => (
              <Line
                key={k.k}
                type="monotone"
                dataKey={k.k}
                stroke={k.color}
                strokeWidth={k.k.includes("gps") || k.k.includes("GPS") ? 1 : 1.6}
                dot={false}
                isAnimationActive={false}
                strokeDasharray={k.k.includes("gps") || k.k.includes("GPS") ? "4 3" : undefined}
                connectNulls
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="px-2 py-1 flex items-center gap-2 border-t border-white/5 bg-[#0a1430]/30">
        {config.keys.map(k => (
          <span key={k.k} className="flex items-center gap-1 text-[9px] tracking-widest font-bold">
            <span className="w-2 h-1.5 rounded-full" style={{ background: k.color }} /> <span style={{ color: k.color }}>{k.name}</span>
          </span>
        ))}
        <span className="ml-auto text-[9px] mono-num text-zinc-500">{data.length} pts</span>
      </div>
    </div>
  );
}

export function useThrottledData(packets: TelemetryPacket[], timeWindow: TimeWindow, fps: number = 10) {
  const lastRenderRef = useRef(0);
  const throttledRef = useRef<TelemetryPacket[]>([]);

  const windowed = useMemo(() => {
    if (timeWindow === -1) return packets;
    const cutoff = Date.now() - timeWindow * 1000;
    return packets.filter(p => p.timestamp >= cutoff);
  }, [packets, timeWindow]);

  const now = Date.now();
  const interval = 1000 / fps;
  if (now - lastRenderRef.current >= interval) {
    lastRenderRef.current = now;
    throttledRef.current = windowed;
  }
  return throttledRef.current;
}
