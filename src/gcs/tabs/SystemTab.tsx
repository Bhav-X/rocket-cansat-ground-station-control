/**
 * System Tab — Diagnostics, data source status, connection health, and configuration.
 */
import { useState } from "react";
import {
  Cpu, Wifi, Radio, Battery, Satellite, Gauge,
  Activity, Database, Clock3, Download, AlertTriangle,
  Settings2, Thermometer, Signal, Rocket, ShieldCheck,
} from "lucide-react";
import type { TelemetryPacket, GcsSettings, FlightPlan, PredictionState } from "@/types/telemetry";
import { fmtMissionTime, fmtNum, dataSourceBadge } from "../components";
import { exportCsv } from "@/gcs/exportCsv";

interface Props {
  latest: TelemetryPacket | null;
  packets: TelemetryPacket[];
  stale: boolean;
  isSim: boolean;
  simRunning: boolean;
  simSpeed: number;
  wsStatus: string;
  cameraStatus: string;
  packetRate: number;
  timeSinceLastPacket: number;
  packetLoss: number;
  settings: GcsSettings;
  setSettings: (s: GcsSettings) => void;
  flightPlan: FlightPlan;
  prediction: PredictionState;
  missionName: string;
}

export default function SystemTab({
  latest, packets, stale, isSim, simRunning, simSpeed,
  wsStatus, cameraStatus, packetRate, timeSinceLastPacket, packetLoss,
  settings, setSettings, flightPlan, prediction, missionName,
}: Props) {
  const [savedPulse, setSavedPulse] = useState(false);

  const saveSettings = () => {
    setSavedPulse(true);
    window.setTimeout(() => setSavedPulse(false), 1400);
  };

  const predStatusColor = prediction.status === "ACTIVE" ? "text-emerald-300"
    : prediction.status === "FALLBACK" ? "text-amber-300"
    : prediction.status === "READY" ? "text-sky-300"
    : prediction.status === "COMPUTING" ? "text-amber-300"
    : "text-zinc-500";

  return (
    <div className="space-y-3">
      {/* Status overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {[
          { label: "DATA SOURCE", value: isSim ? "SIMULATION" : "LIVE TELEMETRY", color: isSim ? "text-amber-300" : "text-emerald-300", icon: Database },
          { label: "CONNECTION", value: stale ? "LOST" : isSim ? "N/A (SIM)" : wsStatus.toUpperCase(), color: stale ? "text-[#ff3d57]" : "text-emerald-300", icon: Wifi },
          { label: "PREDICTION", value: prediction.status, color: predStatusColor, icon: Activity },
          { label: "CAMERA", value: cameraStatus, color: cameraStatus === "CONNECTED" ? "text-emerald-300" : "text-zinc-500", icon: Rocket },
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

      <div className="grid grid-cols-12 gap-3">
        {/* Telemetry health */}
        <div className="col-span-12 lg:col-span-6">
          <div className="gcs-panel rounded-lg overflow-hidden">
            <div className="gcs-panel-header px-4 py-2.5 flex items-center gap-2">
              <Cpu className="w-3.5 h-3.5 text-cyan-200" />
              <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">TELEMETRY HEALTH</span>
            </div>
            <div className="p-3 space-y-2.5 mono-num text-[11px]">
              {[
                { k: "WS STATUS", v: wsStatus.toUpperCase(), c: wsStatus === "connected" ? "text-emerald-400 font-bold" : "text-zinc-500" },
                { k: "PACKETS RECD", v: packets.length.toLocaleString(), c: "text-white font-bold" },
                { k: "PACKET RATE", v: `${packetRate.toFixed(2)} Hz`, c: "text-white" },
                { k: "LAST PACKET", v: timeSinceLastPacket === Infinity ? "—" : `${timeSinceLastPacket.toFixed(2)}s ago`, c: stale ? "text-amber-300" : "text-white" },
                { k: "PACKET LOSS", v: `${packetLoss.toFixed(1)}%`, c: packetLoss > 5 ? "text-[#ff3d57]" : "text-white" },
                { k: "BUFFER", v: `${packets.length.toLocaleString()} / 20,000`, c: "text-white" },
                { k: "MEMORY EST", v: `${(packets.length * 0.24).toFixed(1)} KB`, c: "text-white" },
                { k: "CAMERA", v: cameraStatus, c: cameraStatus === "CONNECTED" ? "text-emerald-400" : "text-zinc-500" },
                { k: "SIM MODE", v: isSim ? `SIM • ${simSpeed}× • ${simRunning ? "RUNNING" : "PAUSED"}` : "LIVE", c: isSim ? "text-amber-300" : "text-emerald-300" },
              ].map(r => (
                <div key={r.k} className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-zinc-500">{r.k}</span>
                  <span className={r.c}>{r.v}</span>
                </div>
              ))}
            </div>
            <div className="px-3 pb-3">
              <div className="h-2 rounded-full bg-zinc-800 overflow-hidden border border-white/5">
                <div className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400" style={{ width: `${Math.min(100, (packets.length / 2000) * 100)}%` }} />
              </div>
              <div className="text-[9px] tracking-widest text-zinc-600 mt-1 text-center">BUFFER • {((packets.length / 20000) * 100).toFixed(1)}%</div>
            </div>
          </div>
        </div>

        {/* Prediction status */}
        <div className="col-span-12 lg:col-span-6">
          <div className="gcs-panel rounded-lg overflow-hidden">
            <div className="gcs-panel-header px-4 py-2.5 flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-cyan-200" />
              <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">PREDICTION ENGINE</span>
            </div>
            <div className="p-3 space-y-2.5 mono-num text-[11px]">
              {[
                { k: "STATUS", v: prediction.status, c: predStatusColor },
                { k: "POINTS", v: prediction.predicted.length.toString(), c: "text-white" },
                { k: "LAST UPDATE", v: prediction.lastUpdate ? new Date(prediction.lastUpdate).toLocaleTimeString("en-GB") : "—", c: "text-white" },
                { k: "FALLBACK ANCHOR", v: prediction.fallbackAnchor ? `PKT ${prediction.fallbackAnchor.packetId}` : "NONE", c: prediction.fallbackAnchor ? "text-amber-300" : "text-zinc-500" },
                { k: "FLIGHT PLAN", v: flightPlan.name, c: "text-white" },
                { k: "VEHICLE MASS", v: `${flightPlan.vehicle.mass} kg`, c: "text-white" },
                { k: "DRAG COEFF", v: flightPlan.vehicle.dragCoefficient.toString(), c: "text-white" },
                { k: "PARACHUTE", v: flightPlan.parachute.enabled ? `${flightPlan.parachute.diameter}m CD=${flightPlan.parachute.dragCoefficient}` : "DISABLED", c: flightPlan.parachute.enabled ? "text-emerald-300" : "text-zinc-500" },
                { k: "WIND", v: `${flightPlan.environment.windSpeed} m/s @ ${flightPlan.environment.windDirection}°`, c: "text-white" },
              ].map(r => (
                <div key={r.k} className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-zinc-500">{r.k}</span>
                  <span className={r.c}>{r.v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Sensor snapshot */}
      <div className="gcs-panel rounded-lg overflow-hidden">
        <div className="gcs-panel-header px-4 py-2.5 flex items-center justify-between">
          <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200 flex items-center gap-2">
            <Gauge className="w-3.5 h-3.5" /> LIVE SENSOR SNAPSHOT
          </span>
          <button onClick={() => exportCsv(packets, missionName)} className="h-6 px-2.5 rounded bg-white/5 border border-white/10 text-[10px] font-bold tracking-widest text-zinc-300 hover:bg-white/10 flex items-center gap-1">
            <Download className="w-3 h-3" /> CSV
          </button>
        </div>
        <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mono-num text-[11px]">
          {[
            { k: "ALT", v: `${fmtNum(latest?.altitude, 1)} m`, icon: Gauge },
            { k: "VEL", v: `${fmtNum(latest?.verticalVelocity, 2)} m/s`, icon: Activity },
            { k: "TEMP", v: `${fmtNum(latest?.temperature, 1)} °C`, icon: Thermometer },
            { k: "VOLT", v: `${fmtNum(latest?.batteryVoltage, 2)} V`, icon: Battery },
            { k: "RSSI", v: `${fmtNum(latest?.rssi, 0)} dBm`, icon: Signal },
            { k: "SAT", v: `${latest?.gpsSatellites ?? "—"}`, icon: Satellite },
          ].map(s => (
            <div key={s.k} className="rounded-lg bg-white/[0.03] border border-white/5 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[9px] tracking-widest text-zinc-500 font-semibold">
                <s.icon className="w-3 h-3" /> {s.k}
              </div>
              <div className="mono-num text-[13px] font-bold text-white mt-1">{s.v}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Settings */}
      <div className="gcs-panel rounded-lg overflow-hidden">
        <div className="gcs-panel-header px-4 py-2.5 flex items-center gap-2">
          <Settings2 className="w-3.5 h-3.5 text-cyan-200" />
          <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">CONFIGURATION</span>
        </div>
        <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[10px] tracking-widest font-semibold text-zinc-500">TEAM NAME</span>
            <input value={settings.teamName} onChange={(e) => setSettings({ ...settings, teamName: e.target.value })} className="mt-1 w-full bg-[#060d1e] border border-white/10 rounded-md px-3 py-2 mono-num text-[12px] text-white focus:border-cyan-400/40 focus:outline-none" />
          </label>
          <label className="block">
            <span className="text-[10px] tracking-widest font-semibold text-zinc-500">MISSION NAME</span>
            <input value={settings.missionName} onChange={(e) => setSettings({ ...settings, missionName: e.target.value })} className="mt-1 w-full bg-[#060d1e] border border-white/10 rounded-md px-3 py-2 mono-num text-[12px] text-white focus:border-cyan-400/40 focus:outline-none" />
          </label>
          <label className="block">
            <span className="text-[10px] tracking-widest font-semibold text-zinc-500">GROUND STATION</span>
            <input value={settings.groundStationName} onChange={(e) => setSettings({ ...settings, groundStationName: e.target.value })} className="mt-1 w-full bg-[#060d1e] border border-white/10 rounded-md px-3 py-2 mono-num text-[12px] text-white focus:border-cyan-400/40 focus:outline-none" />
          </label>
          <label className="block">
            <span className="text-[10px] tracking-widest font-semibold text-zinc-500">WEBSOCKET URL</span>
            <input value={settings.wsUrl} onChange={(e) => setSettings({ ...settings, wsUrl: e.target.value })} placeholder="ws://localhost:8080/telemetry" className="mt-1 w-full bg-[#060d1e] border border-white/10 rounded-md px-3 py-2 mono-num text-[11px] text-white focus:border-cyan-400/40 focus:outline-none" />
          </label>
          <label className="block">
            <span className="text-[10px] tracking-widest font-semibold text-zinc-500">CAMERA URL</span>
            <input value={settings.cameraUrl} onChange={(e) => setSettings({ ...settings, cameraUrl: e.target.value })} placeholder="Leave empty for placeholder" className="mt-1 w-full bg-[#060d1e] border border-white/10 rounded-md px-3 py-2 mono-num text-[11px] text-white focus:border-cyan-400/40 focus:outline-none" />
          </label>
        </div>
        <div className="px-4 pb-3 flex items-center justify-between">
          <span className="text-[10px] tracking-widest text-zinc-600">SETTINGS PERSISTED LOCALLY • NO CLOUD REQUIRED</span>
          <div className="flex gap-2">
            <button onClick={() => exportCsv(packets, missionName)} className="h-7 px-3 rounded bg-cyan-500 text-[#031018] text-[10px] font-bold tracking-widest flex items-center gap-1.5 hover:bg-cyan-400">
              <Download className="w-3.5 h-3.5" /> EXPORT CSV
            </button>
            <button onClick={() => { localStorage.removeItem("gcs_settings_v1"); location.reload(); }} className="h-7 px-3 rounded bg-white/5 border border-white/10 text-[10px] tracking-widest font-bold text-zinc-400 hover:bg-white/10">
              RESET
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
