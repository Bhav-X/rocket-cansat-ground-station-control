import { useEffect, useState } from "react";
import {
  Rocket, Settings2, Download, Play, Pause, RotateCcw,
  Cpu, Radar, BarChart3, Terminal, Navigation, FileText, Gauge,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router";
import { useTelemetry } from "@/gcs/TelemetryContext";
import { exportCsv } from "@/gcs/exportCsv";
import type { GcsTab } from "@/types/telemetry";
import { fmtMissionTime } from "@/gcs/components";

import OverviewTab from "@/gcs/tabs/OverviewTab";
import TelemetryTab from "@/gcs/tabs/TelemetryTab";
import AttitudeTab from "@/gcs/tabs/AttitudeTab";
import GraphsTab from "@/gcs/tabs/GraphsTab";
import PacketLogTab from "@/gcs/tabs/PacketLogTab";
import SerialMonitorTab from "@/gcs/tabs/SerialMonitorTab";
import SystemTab from "@/gcs/tabs/SystemTab";
import FlightPlanDialog from "@/gcs/FlightPlanDialog";
import FlightPlanningTab from "@/gcs/tabs/FlightPlanningTab";
import PredictionTab from "@/gcs/tabs/PredictionTab";

type TimeWindow = 30 | 60 | 300 | 600 | -1;

const TABS: Array<{ id: GcsTab; label: string; icon: typeof Rocket; shortLabel?: string }> = [
  { id: "overview", label: "Overview", icon: Radar },
  { id: "telemetry", label: "Telemetry", icon: Gauge, shortLabel: "TLM" },
  { id: "attitude", label: "Attitude", icon: Navigation },
  { id: "graphs", label: "Graphs", icon: BarChart3 },
  { id: "flightplanning", label: "Flight Plan", icon: Rocket, shortLabel: "Plan" },
  { id: "prediction", label: "Prediction", icon: TrendingUp, shortLabel: "Pred" },
  { id: "packets", label: "Packet Log", icon: FileText, shortLabel: "Packets" },
  { id: "serial", label: "Serial", icon: Terminal },
  { id: "system", label: "System", icon: Cpu },
];

export default function Gcs() {
  const eng = useTelemetry();
  const [timeWindow, setTimeWindow] = useState<TimeWindow>(60);
  const [utc, setUtc] = useState(() => new Date());
  const [initDone, setInitDone] = useState(false);
  const [showFlightPlan, setShowFlightPlan] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setUtc(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setInitDone(true), 1100);
    return () => clearTimeout(t);
  }, []);

  const latest = eng.latest;
  const stale = eng.stale;
  const linkOk = !stale && eng.isSim ? true : eng.wsStatus === "connected" && !stale;
  const gpsOk = eng.conn.gps === "LOCKED";

  if (!initDone) {
    return (
      <div className="min-h-screen bg-[#040a18] flex items-center justify-center relative overflow-hidden">
        <div className="absolute inset-0 gcs-grid-bg opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-cyan-500/[0.03] to-transparent" />
        <div className="relative z-10 text-center">
          <div className="inline-flex items-center gap-3 border border-cyan-400/20 bg-[#0f1a2e]/80 backdrop-blur rounded-full px-4 py-1.5">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping absolute opacity-60" />
            <span className="w-2 h-2 rounded-full bg-cyan-400 relative" />
            <span className="text-[11px] tracking-[0.2em] text-cyan-300 font-semibold">CANSAT GCS — INITIALIZING</span>
          </div>
          <div className="mt-6 flex justify-center">
            <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-[0_0_30px_rgba(0,229,255,0.4)]">
              <Rocket className="w-7 h-7 text-white" />
            </div>
          </div>
          <h1 className="mt-4 text-[13px] tracking-[0.28em] font-bold text-white">CANSAT GROUND CONTROL STATION</h1>
          <p className="text-[11px] tracking-widest text-zinc-500 mt-1">AEROSPACE TELEMETRY • FLIGHT COMPUTER • MISSION CONTROL</p>
        </div>
      </div>
    );
  }

  const renderTab = () => {
    switch (eng.activeTab) {
      case "overview":
        return <OverviewTab latest={latest} packets={eng.packets} stale={stale} isSim={eng.isSim} flightPlan={eng.flightPlan} prediction={eng.prediction} alerts={eng.alerts} />;
      case "telemetry":
        return <TelemetryTab latest={latest} packets={eng.packets} stale={stale} missionName={eng.settings.missionName} />;
      case "attitude":
        return <AttitudeTab latest={latest} stale={stale} />;
      case "graphs":
        return <GraphsTab packets={eng.packets} flightPlan={eng.flightPlan} prediction={eng.prediction} timeWindow={timeWindow} />;
      case "packets":
        return <PacketLogTab packets={eng.packets} visiblePackets={eng.visiblePackets} isLive={eng.isLive} setIsLive={eng.setIsLive} missionName={eng.settings.missionName} packetRate={eng.packetRate} stale={stale} />;
      case "serial":
        return <SerialMonitorTab serialMessages={eng.serialMessages} clearSerial={eng.clearSerial} serialConnected={eng.serialConnected} />;
      case "flightplanning":
        return <FlightPlanningTab flightPlan={eng.flightPlan} setFlightPlan={eng.setFlightPlan} isSim={eng.isSim} />;
      case "prediction":
        return <PredictionTab prediction={eng.prediction} flightPlan={eng.flightPlan} packets={eng.packets} latest={latest} stale={stale} isSim={eng.isSim} />;
      case "system":
        return <SystemTab latest={latest} packets={eng.packets} stale={stale} isSim={eng.isSim} simRunning={eng.simRunning} simSpeed={eng.simSpeed} wsStatus={eng.wsStatus} cameraStatus={eng.cameraStatus} packetRate={eng.packetRate} timeSinceLastPacket={eng.timeSinceLastPacket} packetLoss={eng.packetLoss} settings={eng.settings} setSettings={eng.setSettings} flightPlan={eng.flightPlan} prediction={eng.prediction} missionName={eng.settings.missionName} />;
      default:
        return <OverviewTab latest={latest} packets={eng.packets} stale={stale} isSim={eng.isSim} flightPlan={eng.flightPlan} prediction={eng.prediction} alerts={eng.alerts} />;
    }
  };

  return (
    <div className="min-h-screen bg-[#040a18] text-zinc-100 flex flex-col selection:bg-cyan-400/30">
      <div className="pointer-events-none fixed inset-0 gcs-grid-bg opacity-[0.18]" />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-cyan-500/[0.04] via-transparent to-transparent" />

      <header className="sticky top-0 z-30 backdrop-blur-xl bg-[#070d1e]/90 border-b border-cyan-400/10">
        <div className="mx-auto max-w-[1920px] px-3 xl:px-4 h-[48px] flex items-center gap-2.5">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-[0_0_12px_rgba(0,229,255,0.3)]">
              <Rocket className="w-4 h-4 text-white" />
            </div>
            <div className="hidden md:block min-w-0">
              <div className="text-[10px] font-bold tracking-[0.16em] text-white leading-none truncate max-w-[160px]">{eng.settings.teamName}</div>
              <div className="text-[9px] tracking-[0.12em] text-cyan-300/60 font-semibold leading-none mt-0.5">GCS</div>
            </div>
          </div>

          <div className="h-6 w-px bg-white/10 hidden md:block shrink-0" />

          <div className="flex items-center gap-0.5 bg-[#0f1a2e] rounded-lg p-0.5 border border-white/10 shrink-0">
            <button onClick={() => { eng.setIsSim(true); if (!eng.simRunning) eng.startMission(); }} className={`h-7 px-2.5 rounded-md text-[10px] font-bold tracking-widest flex items-center gap-1 transition whitespace-nowrap ${eng.isSim ? "bg-amber-500/20 border border-amber-500/30 text-amber-300" : "text-zinc-500 hover:text-zinc-300"}`}>
              🧪 SIM
            </button>
            <button onClick={() => eng.setIsSim(false)} className={`h-7 px-2.5 rounded-md text-[10px] font-bold tracking-widest flex items-center gap-1 transition whitespace-nowrap ${!eng.isSim ? "bg-emerald-500/20 border border-emerald-500/30 text-emerald-300" : "text-zinc-500 hover:text-zinc-300"}`}>
              📡 LIVE
            </button>
          </div>

          <div className="h-6 w-px bg-white/10 hidden lg:block shrink-0" />

          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <div>
              <div className="text-[8px] tracking-[0.16em] text-zinc-500 font-semibold leading-none text-center">TIME</div>
              <div className="mono-num text-[15px] font-bold tracking-tight text-white leading-none mt-0.5 whitespace-nowrap" style={{ textShadow: "0 0 8px rgba(0,229,255,0.3)" }}>
                {latest ? fmtMissionTime(latest.missionTime) : "T+ 00:00:00"}
              </div>
            </div>
            <div className="h-6 w-px bg-white/10 shrink-0" />
            <span className={`text-[10px] tracking-widest font-bold px-2 py-1 rounded border whitespace-nowrap ${stale ? "bg-red-500/15 border-red-500/30 text-red-300" : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"}`}>
              {latest?.state ?? "STANDBY"}
            </span>
          </div>

          <div className="h-6 w-px bg-white/10 hidden xl:block shrink-0" />

          <nav className="hidden lg:flex items-center gap-0.5 bg-white/[0.03] border border-white/[0.06] rounded-lg p-0.5 ml-auto mr-1.5">
            {TABS.map(tab => (
              <button key={tab.id} onClick={() => eng.setActiveTab(tab.id)} className={`px-2 py-1.5 rounded-md text-[10px] font-bold tracking-widest flex items-center gap-1 transition whitespace-nowrap ${eng.activeTab === tab.id ? "bg-cyan-500 text-[#031018] shadow-sm" : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"}`}>
                <tab.icon className="w-3 h-3" />
                <span className="hidden 2xl:inline">{tab.label}</span>
                <span className="2xl:hidden">{tab.shortLabel ?? tab.label.slice(0, 4)}</span>
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden md:flex items-center gap-1">
              {[{ k: "TLM", ok: linkOk }, { k: "GPS", ok: gpsOk }].map(it => (
                <div key={it.k} className={`flex items-center gap-1 rounded-full border px-1.5 py-0.5 ${it.ok ? "bg-emerald-500/10 border-emerald-500/20" : "bg-zinc-800 border-white/10"}`}>
                  <span className={`w-1 h-1 rounded-full ${it.ok ? "bg-emerald-400" : "bg-zinc-500"}`} />
                  <span className="text-[9px] tracking-widest font-bold text-zinc-400">{it.k}</span>
                </div>
              ))}
            </div>
            <div className="h-5 w-px bg-white/10 hidden md:block shrink-0" />
            <div className="hidden sm:flex flex-col items-end leading-none shrink-0">
              <span className="text-[8px] tracking-[0.14em] text-zinc-500 font-semibold">UTC</span>
              <span className="mono-num text-[11px] font-bold text-white tracking-widest">{utc.toLocaleTimeString("en-GB", { hour12: false })}</span>
            </div>
            <div className="h-5 w-px bg-white/10 hidden md:block shrink-0" />
            <button onClick={() => setShowFlightPlan(true)} className="h-7 px-2 rounded-md bg-white/5 border border-white/10 flex items-center gap-1 hover:bg-white/10 transition" title="Flight Plan">
              <Settings2 className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden xl:inline text-[9px] tracking-widest font-bold text-zinc-400">PLAN</span>
            </button>
            <Link to="/" className="h-7 px-2 rounded-md bg-white/5 border border-white/10 flex items-center hover:bg-white/10 transition">
              <span className="text-[9px] tracking-widest font-bold text-zinc-400">HOME</span>
            </Link>
          </div>
        </div>

        <div className="border-t border-white/[0.06] bg-[#0a1430]/60 backdrop-blur">
          <div className="mx-auto max-w-[1920px] px-3 xl:px-4 h-[32px] flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <div className="hidden sm:flex items-center gap-1">
                <button onClick={eng.startMission} className="h-6 px-2.5 rounded bg-cyan-500 text-[#031018] text-[10px] font-bold tracking-widest flex items-center gap-1 hover:bg-cyan-400 transition">
                  <Play className="w-3 h-3" /> START
                </button>
                <button onClick={eng.pauseMission} className={`h-6 px-2.5 rounded border text-[10px] font-bold tracking-widest flex items-center gap-1 transition ${eng.simRunning ? "bg-amber-500/15 border-amber-500/30 text-amber-300" : "bg-white/5 border-white/10 text-zinc-300"}`}>
                  {eng.simRunning ? <><Pause className="w-3 h-3" /> PAUSE</> : <><Play className="w-3 h-3" /> RESUME</>}
                </button>
                <button onClick={eng.resetMission} className="h-6 px-2 rounded bg-white/5 border border-white/10 text-[10px] font-bold tracking-widest flex items-center gap-1 hover:bg-white/10 transition">
                  <RotateCcw className="w-3 h-3" /> RESET
                </button>
              </div>
              <div className="flex items-center gap-0.5 bg-[#0f1a2e] rounded p-0.5 border border-white/10">
                {([1, 2, 5, 10] as const).map(s => (
                  <button key={s} onClick={() => eng.setSimSpeed(s)} className={`px-1.5 py-0.5 rounded text-[10px] mono-num font-bold ${eng.simSpeed === s ? "bg-cyan-500 text-[#031018]" : "text-zinc-400 hover:text-white"}`}>{s}×</button>
                ))}
              </div>
            </div>

            <div className="h-4 w-px bg-white/10 hidden md:block" />

            <div className="flex items-center gap-0.5 bg-[#0f1a2e] rounded p-0.5 border border-white/10">
              {([30, 60, 300, 600, -1] as TimeWindow[]).map(w => (
                <button key={String(w)} onClick={() => setTimeWindow(w)} className={`px-2 py-0.5 rounded text-[10px] mono-num font-semibold ${timeWindow === w ? "bg-white text-[#0a1430]" : "text-zinc-400 hover:text-white"}`}>
                  {w === -1 ? "ALL" : w >= 60 ? `${w / 60}M` : `${w}S`}
                </button>
              ))}
            </div>

            <div className="flex-1 hidden md:block" />

            <span className={`hidden sm:inline-flex items-center gap-1 text-[10px] tracking-widest font-semibold ${stale ? "text-[#ff3d57]" : "text-zinc-400"}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${stale ? "bg-[#ff3d57] animate-pulse" : "bg-emerald-400"}`} />
              {stale ? `LOST — ${eng.timeSinceLastPacket.toFixed(1)}s` : `${eng.packetRate.toFixed(1)} Hz`}
            </span>

            <span className={`hidden md:inline-flex items-center gap-1 text-[9px] tracking-widest font-bold px-1.5 py-0.5 rounded border ${eng.prediction.status === "ACTIVE" ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300" : eng.prediction.status === "FALLBACK" ? "bg-amber-500/10 border-amber-500/20 text-amber-300" : eng.prediction.status === "READY" ? "bg-sky-500/10 border-sky-500/20 text-sky-300" : "bg-zinc-800 border-white/10 text-zinc-500"}`}>
              PRED: {eng.prediction.status}
            </span>

            <button onClick={() => exportCsv(eng.packets, eng.settings.missionName)} className="h-6 px-2.5 rounded bg-white text-[#0a1430] text-[10px] font-bold tracking-widest flex items-center gap-1 hover:bg-zinc-100 transition">
              <Download className="w-3 h-3" /> CSV
            </button>
          </div>
        </div>

        {eng.isSim && (
          <div className="bg-amber-500/10 border-y border-amber-500/20 text-center py-0.5">
            <span className="text-[10px] tracking-[0.14em] font-bold text-amber-300">⚠ SIMULATION — SYNTHETIC DATA · PLAN: {eng.flightPlan.name}</span>
          </div>
        )}
        {!eng.isSim && stale && eng.timeSinceLastPacket > 3 && (
          <div className="bg-red-500/10 border-y border-red-500/20 text-center py-0.5">
            <span className="text-[10px] tracking-[0.14em] font-bold text-red-300">⚠ TELEMETRY LOST — {eng.timeSinceLastPacket.toFixed(1)}s AGO</span>
          </div>
        )}
        {!eng.isSim && eng.prediction.status === "FALLBACK" && (
          <div className="bg-sky-500/10 border-y border-sky-500/20 text-center py-0.5">
            <span className="text-[10px] tracking-[0.14em] font-bold text-sky-300">🔵 FALLBACK PREDICTION ACTIVE</span>
          </div>
        )}

        <div className="lg:hidden border-t border-white/[0.06] overflow-x-auto">
          <div className="flex items-center gap-0.5 px-2 py-1.5 min-w-max">
            {TABS.map(tab => (
              <button key={tab.id} onClick={() => eng.setActiveTab(tab.id)} className={`px-2.5 py-1.5 rounded text-[10px] font-bold tracking-widest flex items-center gap-1 transition whitespace-nowrap ${eng.activeTab === tab.id ? "bg-cyan-500 text-[#031018]" : "text-zinc-500 hover:text-zinc-200"}`}>
                <tab.icon className="w-3 h-3" />
                {tab.shortLabel ?? tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1920px] w-full px-3 xl:px-4 py-3 flex-1 relative z-10">
        {renderTab()}
      </main>

      <footer className="border-t border-white/5 py-2 relative z-10">
        <div className="mx-auto max-w-[1920px] px-3 xl:px-4 flex flex-col sm:flex-row items-center justify-between gap-1 text-[9px] tracking-widest text-zinc-600">
          <span>© {new Date().getFullYear()} {eng.settings.teamName} • {eng.settings.groundStationName} • CanSat GCS v2.0</span>
          <span className="flex items-center gap-2">
            <span className="mono-num">T+ {latest ? latest.missionTime.toFixed(1) : "0.0"}s • {latest?.state ?? "STANDBY"}</span>
            <span>•</span>
            <span>{eng.isSim ? "SIM" : "LIVE"} • {eng.packets.length.toLocaleString()} PKTS</span>
          </span>
        </div>
      </footer>

      <FlightPlanDialog open={showFlightPlan} onClose={() => setShowFlightPlan(false)} flightPlan={eng.flightPlan} onSave={eng.setFlightPlan} />

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; height: 5px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(0,229,255,0.18); border-radius: 999px; }
      `}</style>
    </div>
  );
}
