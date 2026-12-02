import { useEffect, useState } from "react";
import {
  Rocket, Settings2, Download, Play, Pause, RotateCcw, Cpu, Radar, BarChart3,
  Terminal, Navigation, FileText, Gauge, TrendingUp, MapPinned, FlaskConical,
  Wind, Clock3, Film, MonitorPlay, WifiOff, Radio,
} from "lucide-react";
import { Link } from "react-router";
import { useTelemetry } from "@/gcs/TelemetryContext";
import { exportCsv } from "@/gcs/exportCsv";
import type { GcsTab } from "@/types/telemetry";
import { fmtMissionTime, Pill, stateColor } from "@/gcs/components";

import OverviewTab from "@/gcs/tabs/OverviewTab";
import TelemetryTab from "@/gcs/tabs/TelemetryTab";
import AttitudeTab from "@/gcs/tabs/AttitudeTab";
import GraphsTab from "@/gcs/tabs/GraphsTab";
import GpsTab from "@/gcs/tabs/GpsTab";
import PpmTab from "@/gcs/tabs/PpmTab";
import WindTab from "@/gcs/tabs/WindTab";
import TimelineTab from "@/gcs/tabs/TimelineTab";
import PlaybackTab from "@/gcs/tabs/PlaybackTab";
import PacketLogTab from "@/gcs/tabs/PacketLogTab";
import SerialMonitorTab from "@/gcs/tabs/SerialMonitorTab";
import SystemTab from "@/gcs/tabs/SystemTab";
import FlightPlanDialog from "@/gcs/FlightPlanDialog";
import FlightPlanningTab from "@/gcs/tabs/FlightPlanningTab";
import PredictionTab from "@/gcs/tabs/PredictionTab";
import PlaybackBar from "@/gcs/PlaybackBar";
import PresentationView from "@/gcs/PresentationView";

const TABS: Array<{ id: GcsTab; label: string; short: string; icon: typeof Rocket }> = [
  { id: "overview", label: "Mission Control", short: "MISSION", icon: Radar },
  { id: "telemetry", label: "Telemetry", short: "TLM", icon: Gauge },
  { id: "attitude", label: "Attitude", short: "ATTITUDE", icon: Navigation },
  { id: "graphs", label: "Graphs", short: "GRAPHS", icon: BarChart3 },
  { id: "gps", label: "GNSS / Map", short: "GNSS", icon: MapPinned },
  { id: "ppm", label: "PPM Sensors", short: "PPM", icon: FlaskConical },
  { id: "wind", label: "Wind Analysis", short: "WIND", icon: Wind },
  { id: "timeline", label: "Timeline & Events", short: "TIMELINE", icon: Clock3 },
  { id: "playback", label: "Black Box", short: "BLACK BOX", icon: Film },
  { id: "packets", label: "Packet Monitor", short: "PACKETS", icon: FileText },
  { id: "serial", label: "Serial Monitor", short: "SERIAL", icon: Terminal },
  { id: "prediction", label: "Prediction", short: "PRED", icon: TrendingUp },
  { id: "flightplanning", label: "Flight Plan", short: "PLAN", icon: Rocket },
  { id: "system", label: "System", short: "SYSTEM", icon: Cpu },
];

export default function Gcs() {
  const eng = useTelemetry();
  const [utc, setUtc] = useState(() => new Date());
  const [initDone, setInitDone] = useState(false);
  const [showFlightPlan, setShowFlightPlan] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setUtc(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setInitDone(true), 500);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && eng.presentation) eng.setPresentation(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [eng.presentation, eng.setPresentation]);

  const latest = eng.latest;
  const stale = eng.stale;
  const linkOk = eng.playback ? true : eng.isSim ? !stale : (eng.wsStatus === "connected" || eng.serialStatus === "connected") && !stale;
  const gpsOk = (latest?.gpsSatellites ?? 0) >= 4;
  const phase = latest?.state ?? "STANDBY";

  if (eng.presentation) {
    return <PresentationView onExit={() => eng.setPresentation(false)} />;
  }

  if (!initDone) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#03060d]">
        <div className="gcs-grid-bg pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative z-10 text-center">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-sky-400/20 bg-[#081120]/80 px-3.5 py-1.5 backdrop-blur">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-sky-400" />
            </span>
            <span className="text-[10px] font-bold tracking-[0.24em] text-sky-300">CANSAT GCS — INITIALISING</span>
          </div>
          <div className="mt-5 flex justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-700 shadow-[0_0_30px_rgba(56,189,248,0.35)]">
              <Rocket className="h-7 w-7 text-white" />
            </div>
          </div>
          <h1 className="mt-4 text-[12px] font-bold tracking-[0.3em] text-white">GROUND CONTROL STATION</h1>
          <p className="mt-1 text-[10px] tracking-[0.22em] text-slate-500">TELEMETRY · FLIGHT COMPUTER · MISSION CONTROL</p>
        </div>
      </div>
    );
  }

  const renderTab = () => {
    switch (eng.activeTab) {
      case "overview":
        return <OverviewTab />;
      case "telemetry":
        return <TelemetryTab latest={latest} packets={eng.packets} stale={stale} missionName={eng.settings.missionName} />;
      case "attitude":
        return <AttitudeTab latest={latest} stale={stale} />;
      case "graphs":
        return <GraphsTab />;
      case "gps":
        return <GpsTab />;
      case "ppm":
        return <PpmTab />;
      case "wind":
        return <WindTab />;
      case "timeline":
        return <TimelineTab />;
      case "playback":
        return <PlaybackTab />;
      case "packets":
        return <PacketLogTab />;
      case "serial":
        return <SerialMonitorTab serialMessages={eng.serialMessages} clearSerial={eng.clearSerial} serialConnected={eng.serialConnected} />;
      case "prediction":
        return <PredictionTab prediction={eng.prediction} flightPlan={eng.flightPlan} packets={eng.packets} latest={latest} stale={stale} isSim={eng.isSim} recorded={!!eng.playback} revision={eng.derivedKey} />;
      case "flightplanning":
        return <FlightPlanningTab flightPlan={eng.flightPlan} setFlightPlan={eng.setFlightPlan} isSim={eng.isSim} />;
      case "system":
        return <SystemTab />;
      default:
        return <OverviewTab />;
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#03060d] text-slate-100 selection:bg-sky-400/30">
      <div className="gcs-grid-bg pointer-events-none fixed inset-0 opacity-[0.13]" />
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(1200px_500px_at_20%_-10%,rgba(56,189,248,0.08),transparent_60%)]" />

      <header className={`sticky top-0 z-30 border-b bg-[#050b16]/95 backdrop-blur-xl ${eng.playback ? "border-violet-400/25" : "border-white/[0.07]"}`}>
        {/* Identity + status */}
        <div className="mx-auto flex min-h-[50px] max-w-[1920px] flex-wrap items-center gap-2.5 px-3 py-1.5 xl:px-4">
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-blue-700 shadow-[0_0_14px_rgba(56,189,248,0.28)]">
              <Rocket className="h-4 w-4 text-white" />
            </div>
            <div className="hidden min-w-0 md:block">
              <div className="max-w-[200px] truncate text-[10px] font-bold leading-none tracking-[0.16em] text-white">{eng.settings.missionName}</div>
              <div className="mt-1 flex items-center gap-1.5 text-[8px] font-semibold leading-none tracking-[0.18em] text-sky-300/70">
                CANSAT GCS <span className="text-slate-700">·</span> {eng.settings.teamName}
              </div>
            </div>
          </Link>

          <div className="hidden h-6 w-px bg-white/10 md:block" />

          <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/10 bg-[#0a1424] p-0.5">
            <button
              onClick={() => { eng.setIsSim(true); if (!eng.simRunning) eng.startMission(); }}
              className={`flex h-7 items-center gap-1 rounded-md px-2 text-[9px] font-bold tracking-[0.14em] whitespace-nowrap transition ${eng.isSim ? "border border-amber-400/30 bg-amber-500/20 text-amber-300" : "text-slate-500 hover:text-slate-300"}`}
            >
              <FlaskConical className="h-3 w-3" /> SIM
            </button>
            <button
              onClick={() => eng.setIsSim(false)}
              className={`flex h-7 items-center gap-1 rounded-md px-2 text-[9px] font-bold tracking-[0.14em] whitespace-nowrap transition ${!eng.isSim ? "border border-emerald-400/30 bg-emerald-500/20 text-emerald-300" : "text-slate-500 hover:text-slate-300"}`}
            >
              <Radio className="h-3 w-3" /> LIVE
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <div>
              <div className="text-center text-[8px] font-semibold leading-none tracking-[0.2em] text-slate-500">MISSION TIME</div>
              <div className="mono-num mt-1 text-[16px] font-bold leading-none tracking-tight text-white gcs-text-glow">
                {fmtMissionTime(latest?.missionTime ?? 0)}
              </div>
            </div>
            <div className="h-6 w-px bg-white/10" />
            <span
              className="rounded border px-2 py-1 text-[10px] font-bold tracking-[0.14em] whitespace-nowrap"
              style={{ color: stateColor(phase), borderColor: `${stateColor(phase)}55`, background: `${stateColor(phase)}18` }}
            >
              {phase.replace("_", " ")}
            </span>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <div className="hidden items-center gap-1 lg:flex">
              {[
                { k: "TLM", ok: linkOk },
                { k: "GPS", ok: gpsOk },
                { k: "CAM", ok: eng.cameraStatus === "CONNECTED" },
              ].map((it) => (
                <span
                  key={it.k}
                  className={`flex items-center gap-1 rounded-full border px-1.5 py-0.5 ${it.ok ? "border-emerald-500/25 bg-emerald-500/10" : "border-white/10 bg-[#0a1424]"}`}
                >
                  <span className={`h-1 w-1 rounded-full ${it.ok ? "bg-emerald-400" : "bg-slate-600"}`} />
                  <span className="text-[8px] font-bold tracking-[0.12em] text-slate-400">{it.k}</span>
                </span>
              ))}
            </div>
            <div className="hidden flex-col items-end leading-none xl:flex">
              <span className="text-[8px] font-semibold tracking-[0.16em] text-slate-500">UTC</span>
              <span className="mono-num text-[11px] font-bold tracking-widest text-slate-200">{utc.toLocaleTimeString("en-GB", { hour12: false })}</span>
            </div>
            <button
              onClick={() => eng.setPresentation(true)}
              className="flex h-7 items-center gap-1 rounded-md border border-sky-400/25 bg-sky-500/10 px-2 text-[9px] font-bold tracking-[0.12em] text-sky-200 hover:bg-sky-500/20"
              title="Presentation mode (Esc to exit)"
            >
              <MonitorPlay className="h-3 w-3" /> <span className="hidden xl:inline">PRESENT</span>
            </button>
            <button
              onClick={() => setShowFlightPlan(true)}
              className="flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 hover:bg-white/10"
              title="Flight plan"
            >
              <Settings2 className="h-3.5 w-3.5 text-sky-300" />
            </button>
          </div>
        </div>

        {/* Navigation + transport */}
        <div className="border-t border-white/[0.06] bg-[#070f1c]/80">
          <div className="mx-auto flex min-h-[36px] max-w-[1920px] items-center gap-2 px-3 py-1 xl:px-4">
            <nav className="scrollbar-none flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => eng.setActiveTab(tab.id)}
                  className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-[9px] font-bold tracking-[0.1em] transition whitespace-nowrap ${
                    eng.activeTab === tab.id
                      ? "bg-sky-500 text-[#031018] shadow-sm"
                      : "text-slate-500 hover:bg-white/[0.05] hover:text-slate-200"
                  }`}
                  title={tab.label}
                >
                  <tab.icon className="h-3 w-3" />
                  {tab.short}
                </button>
              ))}
            </nav>

            <div className="hidden shrink-0 items-center gap-1 md:flex">
              <button onClick={eng.startMission} className="flex h-6 items-center gap-1 rounded bg-sky-500 px-2 text-[9px] font-bold tracking-[0.12em] text-[#031018] hover:bg-sky-400" title="Start mission">
                <Play className="h-3 w-3" /> START
              </button>
              <button
                onClick={eng.pauseMission}
                className={`flex h-6 items-center gap-1 rounded border px-1.5 text-[9px] font-bold tracking-[0.12em] transition ${eng.simRunning ? "border-amber-400/30 bg-amber-500/15 text-amber-300" : "border-white/10 bg-white/5 text-slate-300"}`}
                title={eng.simRunning ? "Pause simulation" : "Resume simulation"}
              >
                {eng.simRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              </button>
              <button onClick={eng.resetMission} className="flex h-6 items-center rounded border border-white/10 bg-white/5 px-1.5 text-slate-300 hover:bg-white/10" title="Reset mission">
                <RotateCcw className="h-3 w-3" />
              </button>
              <div className="flex items-center gap-0.5 rounded border border-white/10 bg-[#0a1424] p-0.5">
                {([1, 2, 5, 10] as const).map((s) => (
                  <button key={s} onClick={() => eng.setSimSpeed(s)} className={`rounded px-1 py-0.5 text-[9px] mono-num font-bold ${eng.simSpeed === s ? "bg-sky-500 text-[#031018]" : "text-slate-400 hover:text-white"}`}>{s}×</button>
                ))}
              </div>
            </div>

            <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
              <span className={`flex items-center gap-1.5 text-[9px] font-semibold tracking-[0.12em] ${stale ? "text-rose-300" : "text-slate-400"}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${stale ? "animate-pulse bg-rose-400" : eng.playback ? "bg-violet-400" : "bg-emerald-400"}`} />
                {eng.playback ? `REC ${eng.playback.rate}×` : `${eng.packetStats.rateHz.toFixed(1)} Hz`}
              </span>
              <Pill tone={eng.packetStats.invalid > 0 ? "warn" : "neutral"}>{eng.packetStats.invalid} INV</Pill>
              <Pill tone={eng.packetStats.lossPct > 5 ? "crit" : "neutral"}>{eng.packetStats.lossPct.toFixed(1)}% LOSS</Pill>
            </div>

            <button
              onClick={() => exportCsv(eng.packets, eng.settings.missionName)}
              className="flex h-6 shrink-0 items-center gap-1 rounded bg-white px-2.5 text-[9px] font-bold tracking-[0.12em] text-[#0a1430] hover:bg-slate-100"
              title="Export buffered telemetry as CSV"
            >
              <Download className="h-3 w-3" /> CSV
            </button>
          </div>
        </div>

        {/* Status ribbons */}
        {eng.playback && (
          <div className="border-y border-violet-400/25 bg-violet-500/10 py-0.5 text-center">
            <span className="text-[9px] font-bold tracking-[0.18em] text-violet-200">
              RECORDED FLIGHT PLAYBACK — LIVE INGESTION IS ISOLATED FROM THIS REPLAY
            </span>
          </div>
        )}
        {!eng.playback && eng.isSim && (
          <div className="border-y border-amber-500/20 bg-amber-500/10 py-0.5 text-center">
            <span className="text-[9px] font-bold tracking-[0.14em] text-amber-300">
              SIMULATION — SYNTHETIC DATA FROM THE FLIGHT PLAN · NOT A REAL FLIGHT
            </span>
          </div>
        )}
        {!eng.playback && !eng.isSim && stale && (
          <div className="flex items-center justify-center gap-2 border-y border-rose-500/25 bg-rose-500/10 py-0.5">
            <WifiOff className="h-3 w-3 text-rose-300" />
            <span className="text-[9px] font-bold tracking-[0.16em] text-rose-300">
              TELEMETRY LOST — {eng.timeSinceLastPacket.toFixed(1)}s SINCE LAST PACKET · VALUES FROZEN
            </span>
          </div>
        )}
      </header>

      <PlaybackBar />

      <main className="relative z-10 mx-auto w-full max-w-[1920px] flex-1 px-3 py-2.5 xl:px-4">
        {renderTab()}
      </main>

      <footer className="relative z-10 border-t border-white/[0.05] py-1.5">
        <div className="mx-auto flex max-w-[1920px] flex-col items-center justify-between gap-1 px-3 text-[9px] tracking-[0.14em] text-slate-600 sm:flex-row xl:px-4">
          <span>© {new Date().getFullYear()} {eng.settings.teamName} · {eng.settings.groundStationName} · Rocket/CanSat Ground Station Control</span>
          <span className="mono-num flex items-center gap-2">
            <span>T+ {(latest?.missionTime ?? 0).toFixed(1)}s</span>
            <span>·</span>
            <span>{latest?.state ?? "STANDBY"}</span>
            <span>·</span>
            <span>{eng.playback ? "RECORDED" : eng.isSim ? "SIM" : "LIVE"} · {eng.packets.length.toLocaleString()} PKTS</span>
          </span>
        </div>
      </footer>

      <FlightPlanDialog open={showFlightPlan} onClose={() => setShowFlightPlan(false)} flightPlan={eng.flightPlan} onSave={eng.setFlightPlan} />
    </div>
  );
}
