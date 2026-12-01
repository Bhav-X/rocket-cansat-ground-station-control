/**
 * Overview Tab — "What is happening with the CanSat right now?"
 *
 * Shows: mission status, key instruments, trajectory preview, warnings.
 * Does NOT show every sensor or graph.
 */
import { useMemo } from "react";
import { motion } from "framer-motion";
import {
  Gauge, Activity, Thermometer, Battery, MapPinned,
  Signal, Compass, Satellite, AlertTriangle, Info,
  Rocket, Wifi, Clock3,
} from "lucide-react";
import type { TelemetryPacket, FlightPlan } from "@/types/telemetry";
import type { PredictionState } from "@/types/telemetry";
import { fmtMissionTime, fmtNum, stateColor, dataSourceBadge } from "../components";

interface Props {
  latest: TelemetryPacket | null;
  packets: TelemetryPacket[];
  stale: boolean;
  isSim: boolean;
  flightPlan: FlightPlan;
  prediction: PredictionState;
  alerts: Array<{ level: string; message: string; missionTime: number }>;
}

export default function OverviewTab({ latest, packets, stale, isSim, flightPlan, prediction, alerts }: Props) {
  const linkOk = !stale && (isSim || true);
  const gpsOk = latest && latest.gpsSatellites >= 4;
  const dsBadge = dataSourceBadge(latest?.dataSource);
  const recent = packets.slice(-20);

  // Mini trajectory from GPS
  const gpsPath = useMemo(() => {
    if (recent.length < 2) return "";
    const lats = recent.map(p => p.latitude);
    const lons = recent.map(p => p.longitude);
    let minLat = Math.min(...lats), maxLat = Math.max(...lats);
    let minLon = Math.min(...lons), maxLon = Math.max(...lons);
    const padLat = Math.max(0.0006, (maxLat - minLat) * 0.35);
    const padLon = Math.max(0.0006, (maxLon - minLon) * 0.35);
    minLat -= padLat; maxLat += padLat;
    minLon -= padLon; maxLon += padLon;
    const dLat = maxLat - minLat || 0.001;
    const dLon = maxLon - minLon || 0.001;
    return recent.map(p => {
      const x = ((p.longitude - minLon) / dLon) * 100;
      const y = 100 - ((p.latitude - minLat) / dLat) * 100;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(" ");
  }, [recent]);

  // Predicted trajectory overlay
  const predPath = useMemo(() => {
    if (prediction.predicted.length < 2 || recent.length < 2) return "";
    const lats = prediction.predicted.map(p => p.latitude);
    const lons = prediction.predicted.map(p => p.longitude);
    let minLat = Math.min(...recent.map(p => p.latitude), ...lats);
    let maxLat = Math.max(...recent.map(p => p.latitude), ...lats);
    let minLon = Math.min(...recent.map(p => p.longitude), ...lons);
    let maxLon = Math.max(...recent.map(p => p.longitude), ...lons);
    const padLat = Math.max(0.0006, (maxLat - minLat) * 0.35);
    const padLon = Math.max(0.0006, (maxLon - minLon) * 0.35);
    minLat -= padLat; maxLat += padLat;
    minLon -= padLon; maxLon += padLon;
    const dLat = maxLat - minLat || 0.001;
    const dLon = maxLon - minLon || 0.001;
    return prediction.predicted.map(p => {
      const x = ((p.longitude - minLon) / dLon) * 100;
      const y = 100 - ((p.latitude - minLat) / dLat) * 100;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(" ");
  }, [prediction.predicted, recent]);

  const recentAlerts = alerts.filter(a => a.level !== "INFO").slice(0, 5);

  return (
    <div className="space-y-3">
      {/* Status row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {[
          { label: "FLIGHT PHASE", value: latest?.state ?? "STANDBY", color: stateColor(latest?.state ?? "STANDBY"), icon: Rocket },
          { label: "DATA SOURCE", value: dsBadge.text, color: dsBadge.color, icon: Wifi },
          { label: "CONNECTION", value: stale ? "LOST" : "CONNECTED", color: stale ? "text-[#ff3d57]" : "text-[#00e676]", icon: Clock3 },
          { label: "GPS", value: gpsOk ? `LOCKED • ${latest?.gpsSatellites ?? 0} SATS` : "NO FIX", color: gpsOk ? "text-[#00e676]" : "text-[#ffca28]", icon: Satellite },
        ].map(s => (
          <div key={s.label} className="gcs-panel rounded-lg px-3 py-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/10 flex items-center justify-center">
              <s.icon className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="min-w-0">
              <div className="text-[9px] tracking-[0.14em] font-semibold text-zinc-500">{s.label}</div>
              <div className={`text-[12px] font-bold tracking-tight truncate ${s.color}`}>{s.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Main grid: instruments + trajectory */}
      <div className="grid grid-cols-12 gap-3">
        {/* Key instruments */}
        <div className="col-span-12 lg:col-span-4 grid grid-cols-2 gap-2 content-start">
          {[
            { label: "ALTITUDE", value: latest?.altitude, unit: "m", icon: Gauge, status: latest && latest.altitude > 800 ? "warn" : "ok" as const },
            { label: "VELOCITY", value: latest?.verticalVelocity, unit: "m/s", icon: Activity, status: "ok" as const },
            { label: "TEMPERATURE", value: latest?.temperature, unit: "°C", icon: Thermometer, status: latest && (latest.temperature > 45 || latest.temperature < -10) ? "warn" : "ok" as const },
            { label: "BATTERY", value: latest?.batteryVoltage, unit: "V", icon: Battery, status: latest && latest.batteryVoltage < 7.0 ? "crit" : latest && latest.batteryVoltage < 7.4 ? "warn" : "ok" as const },
            { label: "SIGNAL", value: latest?.rssi, unit: "dBm", icon: Signal, dec: 0, status: latest && latest.rssi < -82 ? "crit" : latest && latest.rssi < -72 ? "warn" : "ok" as const },
            { label: "ORIENTATION", value: latest?.roll, unit: "°", icon: Compass, status: "ok" as const },
          ].map(t => (
            <div key={t.label} className="gcs-panel rounded-lg px-3 py-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[9px] tracking-[0.14em] font-semibold text-cyan-200/60 flex items-center gap-1">
                  <t.icon className="w-3 h-3" /> {t.label}
                </span>
                <span className={`w-1.5 h-1.5 rounded-full ${stale ? "bg-zinc-600" : t.status === "crit" ? "bg-[#ff3d57]" : t.status === "warn" ? "bg-[#ffca28]" : "bg-[#00e676]"}`} />
              </div>
              <div className="flex items-baseline gap-1 mt-1">
                <span className={`mono-num text-[18px] font-bold ${stale ? "text-zinc-500" : "text-white"}`}>
                  {fmtNum(t.value, t.dec ?? 2)}
                </span>
                <span className="text-[10px] font-semibold text-zinc-500">{t.unit}</span>
              </div>
              {t.label === "ORIENTATION" && latest && (
                <div className="mt-1 flex gap-2 text-[9px] mono-num text-zinc-500">
                  <span>P {fmtNum(latest.pitch, 1)}°</span>
                  <span>Y {fmtNum(latest.yaw, 0)}°</span>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Trajectory + Mission Time */}
        <div className="col-span-12 lg:col-span-5 flex flex-col gap-3">
          {/* GPS Track */}
          <div className="gcs-panel rounded-lg overflow-hidden flex-1 min-h-[200px]">
            <div className="gcs-panel-header px-3 py-2 flex items-center justify-between">
              <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200 flex items-center gap-2">
                <MapPinned className="w-3.5 h-3.5" /> FLIGHT PATH
              </span>
              <div className="flex items-center gap-1.5">
                {prediction.predicted.length > 0 && (
                  <span className="text-[9px] tracking-widest font-bold px-1.5 py-0.5 rounded border bg-sky-500/10 border-sky-500/20 text-sky-300">PRED</span>
                )}
                <span className={`text-[10px] tracking-widest font-bold px-2 py-1 rounded border ${gpsOk ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300" : "bg-amber-500/10 border-amber-500/20 text-amber-300"}`}>
                  ● {gpsOk ? "LOCKED" : "NO FIX"}
                </span>
              </div>
            </div>
            <div className="relative flex-1 bg-[#060d1e] min-h-[180px] overflow-hidden">
              <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "linear-gradient(rgba(0,229,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(0,229,255,0.08) 1px, transparent 1px)", backgroundSize: "24px 24px" }} />
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
                {predPath && (
                  <polyline fill="none" stroke="rgba(148,163,184,0.25)" strokeWidth="0.6" strokeDasharray="3 3" strokeLinejoin="round" strokeLinecap="round" points={predPath} />
                )}
                {gpsPath && (
                  <>
                    <polyline fill="none" stroke="rgba(0,229,255,0.18)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" points={gpsPath} />
                    <polyline fill="none" stroke="rgba(0,229,255,0.85)" strokeWidth="0.7" strokeLinejoin="round" strokeLinecap="round" points={gpsPath} style={{ filter: "drop-shadow(0 0 4px rgba(0,229,255,0.5))" }} />
                  </>
                )}
                <g>
                  <circle cx="18" cy="78" r="1.6" fill="#ffca28" stroke="white" strokeWidth="0.4" />
                  <text x="22" y="79.5" fontSize="3.2" fill="rgba(255,202,40,0.9)" fontWeight="700" style={{ fontFamily: "JetBrains Mono, monospace" }}>GS</text>
                </g>
                {gpsPath && (() => {
                  const pts = gpsPath.split(" ");
                  const last = pts[pts.length - 1]?.split(",").map(Number);
                  if (!last || last.length < 2) return null;
                  return (
                    <g>
                      <circle cx={last[0]} cy={last[1]} r="4.5" fill="none" stroke="rgba(0,230,118,0.5)" strokeWidth="0.6">
                        <animate attributeName="r" values="4.5;7;4.5" dur="1.6s" repeatCount="indefinite" />
                        <animate attributeName="opacity" values="0.9;0.2;0.9" dur="1.6s" repeatCount="indefinite" />
                      </circle>
                      <circle cx={last[0]} cy={last[1]} r="1.8" fill="#00e676" stroke="white" strokeWidth="0.5" />
                    </g>
                  );
                })()}
              </svg>
              <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
                <span className="gcs-panel rounded-md px-2 py-1 text-[10px] mono-num text-white border border-white/10">
                  {latest ? `${latest.latitude.toFixed(4)}° · ${latest.longitude.toFixed(4)}°` : "—"}
                </span>
              </div>
            </div>
          </div>

          {/* Mission time bar */}
          <div className="gcs-panel rounded-lg px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="text-center">
                <div className="text-[9px] tracking-[0.18em] text-zinc-500 font-semibold">MISSION TIME</div>
                <div className="mono-num text-[18px] font-bold text-white" style={{ textShadow: "0 0 10px rgba(0,229,255,0.35)" }}>
                  {latest ? fmtMissionTime(latest.missionTime) : "T+ 00:00:00"}
                </div>
              </div>
              <div className="h-8 w-px bg-white/10" />
              <div>
                <div className="text-[9px] tracking-[0.14em] text-zinc-500 font-semibold">PACKETS</div>
                <div className="mono-num text-[13px] font-bold text-white">{packets.length.toLocaleString()}</div>
              </div>
            </div>
            <div className={`rounded-full px-3 py-1.5 text-[11px] font-bold tracking-widest border ${stale ? "bg-red-500/15 border-red-500/30 text-red-300" : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"}`}>
              {stale ? "LINK LOST" : "● TELEMETRY OK"}
            </div>
          </div>
        </div>

        {/* Alerts + Warnings */}
        <div className="col-span-12 lg:col-span-3 flex flex-col gap-3">
          <div className="gcs-panel rounded-lg overflow-hidden flex-1 min-h-[200px]">
            <div className="gcs-panel-header px-3 py-2 flex items-center justify-between">
              <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5" /> WARNINGS
              </span>
              <span className="text-[10px] mono-num text-zinc-500">{recentAlerts.length}</span>
            </div>
            <div className="flex-1 overflow-auto divide-y divide-white/5 custom-scrollbar">
              {recentAlerts.length === 0 ? (
                <div className="p-4 text-center">
                  <Info className="w-4 h-4 text-zinc-600 mx-auto" />
                  <div className="text-[10px] tracking-widest font-semibold text-zinc-500 mt-1">NO WARNINGS</div>
                </div>
              ) : (
                recentAlerts.map((a, i) => (
                  <div key={i} className="px-3 py-2 flex gap-2">
                    <span className={`mt-0.5 w-1.5 h-1.5 rounded-full shrink-0 ${a.level === "CRITICAL" || a.level === "ERROR" ? "bg-[#ff3d57]" : "bg-[#ffca28]"}`} />
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold tracking-widest text-zinc-400">{a.level}</div>
                      <div className="text-[11px] leading-4 text-zinc-200 mt-0.5 line-clamp-2">{a.message}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Altitude mini profile */}
          <div className="gcs-panel rounded-lg overflow-hidden">
            <div className="gcs-panel-header px-3 py-2 flex items-center justify-between">
              <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">ALTITUDE PROFILE</span>
              <span className="mono-num text-[11px] font-bold text-white">{fmtNum(latest?.altitude, 0)} <span className="text-[10px] text-zinc-500">m</span></span>
            </div>
            <div className="h-[72px] p-2">
              <div className="h-full rounded bg-[#060d1e] border border-white/5 flex items-end gap-[2px] p-2">
                {(() => {
                  const n = 11;
                  const slice = packets.slice(-n);
                  const maxAlt = Math.max(1, ...slice.map(p => p.altitude));
                  const bars = slice.length ? slice.map(p => Math.max(10, Math.round((p.altitude / maxAlt) * 82))) : Array.from({ length: n }, (_, i) => 10 + i * 7);
                  return bars.map((h, i) => (
                    <span key={i} className={`flex-1 rounded-full transition-all duration-300 ${stale ? "bg-slate-600/60" : "bg-sky-400/90"}`} style={{ height: `${h}%`, opacity: 0.92 - i * 0.02 }} />
                  ));
                })()}
              </div>
            </div>
            <div className="px-3 pb-2 grid grid-cols-3 text-center gap-1">
              {[
                ["ROLL", latest ? `${latest.roll > 0 ? "+" : ""}${latest.roll.toFixed(1)}°` : "—"],
                ["PITCH", latest ? `${latest.pitch > 0 ? "+" : ""}${latest.pitch.toFixed(1)}°` : "—"],
                ["YAW", latest ? `${latest.yaw.toFixed(0)}°` : "—"],
              ].map(([k, v]) => (
                <div key={k}>
                  <div className="text-[9px] tracking-wide font-semibold text-zinc-500">{k}</div>
                  <div className="font-mono text-[11px] font-bold text-white truncate">{v}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
