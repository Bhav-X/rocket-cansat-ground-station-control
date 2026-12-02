import { useState, useMemo } from "react";
import { Link } from "react-router";
import {
  ArrowLeft,
  Settings2,
  Radio,
  Video,
  Cpu,
  Download,
  ShieldCheck,
  Wifi,
  Activity,
  Database,
  FileText,
  AlertTriangle,
  Gauge,
  Play,
  Pause,
  RotateCcw,
  Monitor,
  Rocket,
  Thermometer,
  Signal,
  Satellite,
} from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import { exportCsv } from "@/gcs/exportCsv";

function fmtMissionTime(s: number) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `T+ ${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export default function Admin() {
  const eng = useTelemetry();
  const [savedPulse, setSavedPulse] = useState(false);
  const latest = eng.latest;

  const saveSettings = () => {
    setSavedPulse(true);
    window.setTimeout(() => setSavedPulse(false), 1400);
  };

  const stale = eng.stale;
  const gpsOk = eng.conn.gps === "LOCKED";

  // small helper for live snapshot
  const snapshot = useMemo(() => {
    if (!latest) return null;
    return {
      alt: latest.altitude.toFixed(1),
      vel: latest.verticalVelocity.toFixed(2),
      temp: latest.temperature.toFixed(1),
      bat: latest.batteryVoltage.toFixed(2),
      rssi: latest.rssi.toFixed(0),
    };
  }, [latest]);

  return (
    <div className="min-h-screen bg-[#070b18] text-zinc-100 flex flex-col">
      <div className="pointer-events-none fixed inset-0 gcs-grid-bg opacity-[0.12]" />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-sky-500/[0.04] via-transparent to-transparent" />

      {/* Header — consistent with Landing + Mission Control */}
      <header className="sticky top-0 z-30 backdrop-blur-xl bg-[#070d1e]/90 border-b border-white/[0.07]">
        <div className="mx-auto max-w-[1280px] px-4 h-[56px] flex items-center gap-3">
          <Link to="/" className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(56,189,248,0.3)]">
            <Rocket className="w-4 h-4 text-white" />
          </Link>
          <div className="min-w-0 hidden sm:block">
            <div className="text-[11px] font-bold tracking-[0.16em] text-white leading-none">CANSAT MISSION</div>
            <div className="text-[10px] tracking-[0.14em] font-semibold text-sky-300/70 leading-none mt-0.5">CONTROL CENTRE</div>
          </div>
          <div className="min-w-0 sm:hidden">
            <div className="text-[12px] font-semibold tracking-tight text-white leading-none">Control Centre</div>
            <div className="text-[11px] tracking-wide text-slate-400 leading-none mt-0.5">Configuration & diagnostics</div>
          </div>
          <div className="h-8 w-px bg-white/10 hidden lg:block ml-1" />
          <div className="hidden lg:block text-[11px] leading-none ml-1">
            <div className="text-[10px] tracking-[0.14em] font-semibold text-slate-500">MISSION</div>
            <div className="mono-num text-[12px] font-bold tracking-wide text-white mt-0.5 truncate max-w-[180px]">{eng.settings.missionName}</div>
          </div>
          <div className="flex-1" />
          <nav className="hidden md:flex items-center gap-1 rounded-full bg-white/[0.04] border border-white/10 p-1">
            <Link to="/" className="gcs-nav-pill rounded-full px-3.5 py-1.5 text-[12px] font-medium">
              Overview
            </Link>
            <Link to="/gcs" className="gcs-nav-pill rounded-full px-3.5 py-1.5 text-[12px] font-medium">
              Mission Control
            </Link>
            <span className="gcs-nav-pill-active rounded-full px-3.5 py-1.5 text-[12px] font-semibold">Control Centre</span>
          </nav>
          <Link
            to="/gcs"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white text-[#070b18] px-3.5 py-2 text-[12px] font-semibold hover:bg-slate-100"
          >
            <Monitor className="w-3.5 h-3.5" /> Mission Control
          </Link>
          <Link to="/gcs" className="sm:hidden w-8 h-8 rounded-full bg-white text-[#070b18] flex items-center justify-center">
            <Monitor className="w-4 h-4" />
          </Link>
        </div>
      </header>

      {/* Mobile nav */}
      <div className="md:hidden border-b border-white/[0.06] bg-[#070d1e]/80 backdrop-blur">
        <div className="mx-auto max-w-[1280px] px-4 py-2.5 flex items-center gap-2">
          <Link to="/" className="gcs-nav-pill rounded-full px-3 py-1.5 text-[12px] font-medium flex items-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5" /> Overview
          </Link>
          <Link to="/gcs" className="gcs-nav-pill rounded-full px-3 py-1.5 text-[12px] font-medium">
            Mission
          </Link>
          <span className="ml-auto text-[11px] tracking-wide text-slate-500">Control Centre</span>
        </div>
      </div>

      <main className="mx-auto max-w-[1280px] w-full px-4 py-6 flex flex-col gap-6 relative z-10 flex-1">
        {/* Intro + live snapshot */}
        <section className="gcs-panel rounded-2xl overflow-hidden">
          <div className="px-6 py-5 flex flex-col lg:flex-row lg:items-start gap-5">
            <div className="flex-1 min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full bg-sky-500/10 border border-sky-500/20 px-2.5 py-1">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-300" />
                <span className="text-[11px] font-semibold tracking-wide text-sky-200">Internal team environment</span>
                <span className="hidden sm:inline w-px h-3 bg-white/10" />
                <span className="hidden sm:inline text-[11px] tracking-wide text-slate-300">Same data on every device</span>
              </div>
              <h1 className="mt-3 text-[22px] font-semibold tracking-tight text-white">
                Configure the mission ground system
              </h1>
              <p className="mt-1.5 text-[13px] leading-5 text-slate-400 max-w-[640px]">
                This site runs locally and is shared by your entire team. Everyone views the same live telemetry and
                flight analytics. No individual accounts are required. Use this control centre to set up your telemetry
                link, camera feed, and mission details, and to review diagnostics before flight.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium ${
                    eng.isSim
                      ? "bg-amber-500/10 border-amber-500/20 text-amber-200"
                      : "bg-emerald-500/10 border-emerald-500/20 text-emerald-200"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${eng.isSim ? "bg-amber-400 animate-pulse" : "bg-emerald-400 animate-pulse"}`} />
                  {eng.isSim ? "Simulation active" : "Live telemetry mode"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/10 px-3 py-1.5 text-[12px] font-medium text-slate-200">
                  <Database className="w-3.5 h-3.5 text-slate-400" /> {eng.packets.length.toLocaleString()} packets buffered
                </span>
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold tracking-wide ${stale ? "bg-amber-500/10 border-amber-500/20 text-amber-200" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-200"}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${stale ? "bg-amber-400" : "bg-emerald-400 animate-pulse"}`} />
                  {stale ? `Stale · ${eng.timeSinceLastPacket.toFixed(1)}s` : `Live · ${eng.packetRate.toFixed(1)} Hz`}
                </span>
              </div>
            </div>

            {/* Live snapshot card — proves shared state */}
            <div className="w-full lg:w-[380px] shrink-0 rounded-2xl bg-[#070b18] border border-white/10 overflow-hidden">
              <div className="px-4 py-3 flex items-center justify-between border-b border-white/10 bg-white/[0.02]">
                <span className="text-[11px] font-semibold tracking-[0.14em] text-sky-200 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" /> LIVE SNAPSHOT
                </span>
                <span className={`text-[10px] font-bold tracking-wide px-2 py-1 rounded-full border ${latest?.state === "DESCENT" ? "bg-amber-500/15 border-amber-500/20 text-amber-200" : latest?.state === "LANDED" ? "bg-emerald-500/15 border-emerald-500/20 text-emerald-200" : "bg-sky-500/15 border-sky-500/20 text-sky-200"}`}>
                  {latest?.state ?? "STANDBY"}
                </span>
              </div>
              {latest && snapshot ? (
                <div className="p-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[10px] tracking-[0.14em] font-semibold text-slate-500">MISSION TIME</span>
                    <span className="mono-num text-[13px] font-bold tracking-tight text-white">{fmtMissionTime(latest.missionTime)}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-2.5 text-center">
                      <div className="text-[9px] tracking-[0.14em] font-semibold text-sky-300/70 flex items-center justify-center gap-1"><Gauge className="w-3 h-3" /> ALT</div>
                      <div className={`mono-num text-[13px] font-bold tracking-tight mt-1 ${stale ? "text-slate-400" : "text-white"}`}>{snapshot.alt}<span className="text-[10px] font-semibold text-slate-500"> m</span></div>
                    </div>
                    <div className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-2.5 text-center">
                      <div className="text-[9px] tracking-[0.14em] font-semibold text-sky-300/70 flex items-center justify-center gap-1"><Thermometer className="w-3 h-3" /> TEMP</div>
                      <div className={`mono-num text-[13px] font-bold tracking-tight mt-1 ${stale ? "text-slate-400" : "text-white"}`}>{snapshot.temp}<span className="text-[10px] font-semibold text-slate-500"> °C</span></div>
                    </div>
                    <div className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-2.5 text-center">
                      <div className="text-[9px] tracking-[0.14em] font-semibold text-sky-300/70 flex items-center justify-center gap-1"><Signal className="w-3 h-3" /> SIG</div>
                      <div className={`mono-num text-[13px] font-bold tracking-tight mt-1 ${stale ? "text-slate-400" : "text-white"}`}>{snapshot.rssi}<span className="text-[10px] font-semibold text-slate-500"> dBm</span></div>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-lg bg-white/[0.03] border border-white/5 px-3 py-2 flex justify-between">
                      <span className="text-slate-500 font-medium tracking-wide text-[10px]">BATTERY</span>
                      <span className={`mono-num font-bold ${latest.batteryVoltage < 7.0 ? "text-amber-300" : "text-white"}`}>{snapshot.bat} V</span>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] border border-white/5 px-3 py-2 flex justify-between">
                      <span className="text-slate-500 font-medium tracking-wide text-[10px]">GPS</span>
                      <span className={`font-bold flex items-center gap-1 ${gpsOk ? "text-emerald-300" : "text-amber-300"}`}><Satellite className="w-3 h-3" /> {gpsOk ? "LOCKED" : "NO FIX"}</span>
                    </div>
                  </div>
                  <div className="mt-2 text-[10px] tracking-wide text-slate-500 flex items-center justify-between">
                    <span className="mono-num">PKT {latest.packetId.toString().padStart(4, "0")} · {latest.latitude.toFixed(4)}°, {latest.longitude.toFixed(4)}°</span>
                    <Link to="/gcs" className="text-sky-300 hover:text-sky-200 font-semibold">Open →</Link>
                  </div>
                </div>
              ) : (
                <div className="p-6 text-center">
                  <div className="w-8 h-8 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center mx-auto">
                    <Radio className="w-4 h-4 text-slate-500" />
                  </div>
                  <div className="mt-2 text-[12px] font-medium tracking-tight text-slate-300">Awaiting telemetry</div>
                  <div className="text-[11px] leading-4 text-slate-500">Start simulation in Mission Control or connect your radio bridge.</div>
                </div>
              )}
            </div>
          </div>
          <div className="px-6 py-3 bg-white/[0.02] border-t border-white/5 flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-slate-500">Quick actions</span>
            <span className="hidden sm:inline text-white/10">•</span>
            <button
              onClick={eng.startMission}
              className="inline-flex items-center gap-1.5 rounded-full bg-sky-500 text-white px-3 py-1.5 text-[12px] font-semibold hover:bg-sky-400"
            >
              <Play className="w-3.5 h-3.5" /> Start mission
            </button>
            <button
              onClick={eng.pauseMission}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 px-3 py-1.5 text-[12px] font-medium text-slate-200 hover:bg-white/10"
            >
              {eng.simRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {eng.simRunning ? "Pause" : "Resume"}
            </button>
            <button
              onClick={eng.resetMission}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 px-3 py-1.5 text-[12px] font-medium text-slate-200 hover:bg-white/10"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <span className="flex-1" />
            <button
              onClick={() => exportCsv(eng.packets, eng.settings.missionName)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#070b18] px-3 py-1.5 text-[12px] font-semibold hover:bg-slate-100"
            >
              <Download className="w-3.5 h-3.5" /> Export complete log (CSV)
            </button>
          </div>
        </section>

        {/* Configuration */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 gcs-panel rounded-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-500/20 flex items-center justify-center">
                  <Settings2 className="w-3.5 h-3.5 text-sky-300" />
                </div>
                <h2 className="text-[13px] font-semibold tracking-tight text-white">Mission and station</h2>
                <span className="ml-auto hidden sm:inline text-[11px] tracking-wide text-slate-500">Shared settings — applied to all viewers</span>
              </div>
            </div>
            <div className="p-5 space-y-4 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-[11px] font-medium tracking-wide text-slate-400">Mission name</span>
                  <input
                    value={eng.settings.missionName}
                    onChange={(e) => eng.setSettings({ ...eng.settings, missionName: e.target.value })}
                    placeholder="Flight 01 — Integration Test"
                    className="mt-1.5 w-full rounded-xl bg-[#070b18] border border-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-slate-600 focus:border-sky-500/40 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                  <span className="mt-1 block text-[11px] leading-4 text-slate-500">
                    Appears in the dashboard header and exported file names.
                  </span>
                </label>
                <label className="block">
                  <span className="text-[11px] font-medium tracking-wide text-slate-400">Team</span>
                  <input
                    value={eng.settings.teamName}
                    onChange={(e) => eng.setSettings({ ...eng.settings, teamName: e.target.value })}
                    placeholder="CanSat Team"
                    className="mt-1.5 w-full rounded-xl bg-[#070b18] border border-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-slate-600 focus:border-sky-500/40 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-[11px] font-medium tracking-wide text-slate-400">Ground station</span>
                <input
                  value={eng.settings.groundStationName}
                  onChange={(e) => eng.setSettings({ ...eng.settings, groundStationName: e.target.value })}
                  placeholder="Ground Station Alpha"
                  className="mt-1.5 w-full rounded-xl bg-[#070b18] border border-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-slate-600 focus:border-sky-500/40 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </label>

              <div className="h-px bg-white/[0.06]" />

              <h3 className="text-[12px] font-semibold tracking-tight text-white flex items-center gap-2">
                <Wifi className="w-3.5 h-3.5 text-sky-300" /> Telemetry link
              </h3>
              <label className="block">
                <span className="text-[11px] font-medium tracking-wide text-slate-400">WebSocket endpoint</span>
                <input
                  value={eng.settings.wsUrl}
                  onChange={(e) => eng.setSettings({ ...eng.settings, wsUrl: e.target.value })}
                  placeholder="ws://localhost:8080/telemetry"
                  className="mt-1.5 w-full rounded-xl bg-[#070b18] border border-white/10 px-3.5 py-2.5 font-mono text-[12px] text-white placeholder:text-slate-600 focus:border-sky-500/40 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
                <span className="mt-1.5 block text-[11px] leading-4 text-slate-500">
                  Your radio bridge should broadcast packets here. Expected payload:{" "}
                  <code className="rounded bg-white/5 border border-white/10 px-1 py-0.5 font-mono text-[10px] text-slate-300">
                    {"{ packetId, altitude, temperature, pressure, batteryVoltage, latitude, longitude, … }"}
                  </code>
                </span>
              </label>

              <label className="block">
                <span className="text-[11px] font-medium tracking-wide text-slate-400">Camera feed URL</span>
                <input
                  value={eng.settings.cameraUrl}
                  onChange={(e) => eng.setSettings({ ...eng.settings, cameraUrl: e.target.value })}
                  placeholder="https://your-camera/stream.mjpg — leave empty to show the standby view"
                  className="mt-1.5 w-full rounded-xl bg-[#070b18] border border-white/10 px-3.5 py-2.5 font-mono text-[12px] text-white placeholder:text-slate-600 focus:border-sky-500/40 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/10 px-4 py-3">
                <div>
                  <div className="text-[12px] font-medium text-white">Simulation mode</div>
                  <div className="text-[11px] leading-4 text-slate-500">Generate realistic flight data when no hardware is connected.</div>
                </div>
                <button
                  onClick={() => eng.setIsSim(!eng.isSim)}
                  aria-pressed={eng.isSim}
                  className={`relative w-11 h-6 rounded-full border transition ${eng.isSim ? "bg-sky-500 border-sky-400" : "bg-slate-800 border-white/10"}`}
                >
                  <span
                    className="absolute top-[2px] h-5 w-5 rounded-full bg-white shadow transition-all"
                    style={{ left: eng.isSim ? "22px" : "2px" }}
                  />
                </button>
              </label>

              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={saveSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-sky-400"
                >
                  <ShieldCheck className="w-4 h-4" /> Save configuration
                </button>
                <span className={`text-[12px] transition ${savedPulse ? "text-emerald-300 opacity-100" : "text-transparent opacity-0"}`}>
                  Saved to this browser.
                </span>
                <span className="flex-1" />
                <button
                  onClick={() => {
                    localStorage.removeItem("gcs_settings_v1");
                    location.reload();
                  }}
                  className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2 text-[12px] font-medium text-slate-300 hover:bg-white/10"
                >
                  Restore defaults
                </button>
              </div>
              <p className="text-[11px] leading-4 text-slate-500">
                Settings are stored locally in this browser. For a fully shared setup, run the same configuration on
                each team computer or host the app once on your local network and open it from every device.
              </p>
            </div>
          </section>

          <div className="lg:col-span-5 flex flex-col gap-6">
            <section className="gcs-panel rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/20 flex items-center justify-center">
                  <Gauge className="w-3.5 h-3.5 text-amber-300" />
                </div>
                <h2 className="text-[13px] font-semibold tracking-tight text-white">Display preferences</h2>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-[11px] font-medium tracking-wide text-slate-400">Default time window</span>
                    <select
                      value={eng.settings.timeWindow}
                      onChange={(e) => eng.setSettings({ ...eng.settings, timeWindow: Number(e.target.value) })}
                      className="mt-1.5 w-full rounded-xl bg-[#070b18] border border-white/10 px-3 py-2.5 text-[13px] text-white focus:border-sky-500/40 focus:outline-none"
                    >
                      <option value={30}>30 seconds</option>
                      <option value={60}>60 seconds</option>
                      <option value={300}>5 minutes</option>
                      <option value={600}>10 minutes</option>
                      <option value={3600}>Entire mission</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium tracking-wide text-slate-400">Update cadence</span>
                    <select
                      value={eng.settings.graphRate}
                      onChange={(e) => eng.setSettings({ ...eng.settings, graphRate: Number(e.target.value) })}
                      className="mt-1.5 w-full rounded-xl bg-[#070b18] border border-white/10 px-3 py-2.5 text-[13px] text-white focus:border-sky-500/40 focus:outline-none"
                    >
                      <option value={1}>1 Hz</option>
                      <option value={5}>5 Hz</option>
                      <option value={10}>10 Hz</option>
                    </select>
                  </label>
                </div>
                <div className="rounded-xl bg-sky-500/[0.06] border border-sky-500/15 px-3.5 py-3">
                  <div className="text-[12px] font-medium text-sky-200">Tip</div>
                  <div className="mt-1 text-[12px] leading-5 text-slate-400">
                    The dashboard also lets you pause the live view, change the time window, and accelerate the
                    simulation. This choice only sets the default when the page is opened.
                  </div>
                </div>
              </div>
            </section>

            <section className="gcs-panel rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center">
                  <Cpu className="w-3.5 h-3.5 text-slate-300" />
                </div>
                <h2 className="text-[13px] font-semibold tracking-tight text-white">Data logging and diagnostics</h2>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-white/[0.03] border border-white/10 px-3 py-3 text-center">
                    <div className="text-[10px] font-medium tracking-wide text-slate-500">Buffered packets</div>
                    <div className="mt-1 font-mono text-[18px] font-semibold tracking-tight text-white">
                      {eng.packets.length.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500">/ {eng.bufferCapacity.toLocaleString()} capacity</div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/10 px-3 py-3 text-center">
                    <div className="text-[10px] font-medium tracking-wide text-slate-500">Packet rate</div>
                    <div className="mt-1 font-mono text-[18px] font-semibold tracking-tight text-white">
                      {eng.packetRate.toFixed(1)}
                      <span className="text-[11px] font-normal text-slate-500"> Hz</span>
                    </div>
                    <div className="text-[10px] text-slate-500">rolling average</div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/10 px-3 py-3 text-center">
                    <div className="text-[10px] font-medium tracking-wide text-slate-500">Last packet</div>
                    <div className="mt-1 font-mono text-[13px] font-semibold text-white">
                      {eng.timeSinceLastPacket === Infinity ? "—" : `${eng.timeSinceLastPacket.toFixed(1)}s ago`}
                    </div>
                    <div className={`text-[10px] font-medium ${eng.stale ? "text-amber-300" : "text-emerald-300"}`}>
                      {eng.stale ? "Stale" : "Current"}
                    </div>
                  </div>
                </div>

                <div className="h-2 rounded-full bg-slate-800 border border-white/5 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all"
                    style={{ width: `${Math.min(100, (eng.packets.length / eng.bufferCapacity) * 100)}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="flex justify-between rounded-lg bg-white/[0.03] border border-white/5 px-3 py-2.5">
                    <span className="text-slate-500">Link</span>
                    <span className={eng.wsStatus === "connected" || eng.isSim ? "text-emerald-300 font-semibold" : "text-amber-300"}>
                      {eng.isSim ? "Simulation" : eng.wsStatus.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between rounded-lg bg-white/[0.03] border border-white/5 px-3 py-2.5">
                    <span className="text-slate-500">Camera</span>
                    <span className={eng.cameraStatus === "CONNECTED" ? "text-emerald-300" : "text-slate-400"}>
                      {eng.cameraStatus === "CONNECTED" ? "Connected" : "No signal"}
                    </span>
                  </div>
                  <div className="flex justify-between rounded-lg bg-white/[0.03] border border-white/5 px-3 py-2.5">
                    <span className="text-slate-500">GPS</span>
                    <span className={eng.conn.gps === "LOCKED" ? "text-emerald-300" : "text-amber-300"}>
                      {eng.conn.gps === "LOCKED" ? "Locked" : "No fix"}
                    </span>
                  </div>
                  <div className="flex justify-between rounded-lg bg-white/[0.03] border border-white/5 px-3 py-2.5">
                    <span className="text-slate-500">Estimated size</span>
                    <span className="text-white">{(eng.packets.length * 0.24).toFixed(1)} KB</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => exportCsv(eng.packets, eng.settings.missionName)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#070b18] px-3.5 py-2 text-[12px] font-semibold hover:bg-slate-100"
                  >
                    <FileText className="w-3.5 h-3.5" /> Full export (CSV)
                  </button>
                  <button
                    onClick={() => exportCsv(eng.packets.slice(-5000), `${eng.settings.missionName} — Recent`)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 px-3.5 py-2 text-[12px] font-medium text-slate-200 hover:bg-white/10"
                  >
                    <Download className="w-3.5 h-3.5" /> Recent 5,000
                  </button>
                </div>
                <p className="text-[11px] leading-4 text-slate-500">
                  Exports include altitude, velocity, temperature, pressure, battery, GPS, IMU, orientation, signal
                  strength, and mission phase for every logged packet.
                </p>
              </div>
            </section>
          </div>
        </div>

        <section className="gcs-panel rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.06] flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <Radio className="w-3.5 h-3.5 text-slate-300" />
            </div>
            <h2 className="text-[13px] font-semibold tracking-tight text-white">How to connect real hardware</h2>
            <span className="ml-auto hidden sm:inline text-[11px] tracking-wide text-slate-500">
              No interface changes are needed — only the data source
            </span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-0">
            <div className="lg:col-span-7 p-5">
              <div className="rounded-xl bg-[#070b18] border border-white/10 p-4">
                <pre className="font-mono text-[11px] leading-5 text-slate-300 whitespace-pre-wrap">
                  {`CanSat  →  Radio Link (LoRa, XBee, or Wi-Fi)\n        →  Ground receiver (ESP32, Raspberry Pi, or radio modem)\n        →  Bridge service (serial to WebSocket)\n        →  ${eng.settings.wsUrl || "ws://localhost:8080/telemetry"}  →  Mission dashboard\n        →  Shared view on every team computer`}
                </pre>
              </div>
              <ol className="mt-4 space-y-2 text-[12px] leading-5 text-slate-400">
                <li className="flex gap-2">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-white text-[#070b18] flex items-center justify-center text-[11px] font-bold shrink-0">
                    1
                  </span>
                  <span>Run a small bridge on the ground station that reads from the radio/serial port and broadcasts JSON over WebSocket.</span>
                </li>
                <li className="flex gap-2">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-white text-[#070b18] flex items-center justify-center text-[11px] font-bold shrink-0">
                    2
                  </span>
                  <span>Set the WebSocket endpoint above and switch off simulation mode. The dashboard will reconnect automatically.</span>
                </li>
                <li className="flex gap-2">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-white text-[#070b18] flex items-center justify-center text-[11px] font-bold shrink-0">
                    3
                  </span>
                  <span>The same packet format drives both simulation and live data, so no dashboard changes are required.</span>
                </li>
              </ol>
            </div>
            <div className="lg:col-span-5 lg:border-l border-white/[0.06] p-5 bg-white/[0.02]">
              <h3 className="text-[12px] font-semibold tracking-tight text-white flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400" /> Expected packet format
              </h3>
              <div className="mt-3 rounded-xl bg-[#070b18] border border-white/10 overflow-hidden">
                <div className="px-3 py-2 bg-white/[0.03] border-b border-white/5 text-[11px] font-medium tracking-wide text-slate-400">
                  JSON over WebSocket
                </div>
                <pre className="p-3 font-mono text-[10px] leading-4 text-slate-300 overflow-auto">
                  {`{\n  "packetId": 1042,\n  "missionTime": 32.4,\n  "altitude": 542.3,\n  "verticalVelocity": 8.4,\n  "temperature": 23.7,\n  "pressure": 95.2,\n  "batteryVoltage": 7.41,\n  "latitude": 12.9716,\n  "longitude": 77.5946,\n  "rssi": -61,\n  "state": "ASCENT"\n}`}
                </pre>
              </div>
              <p className="mt-3 text-[11px] leading-4 text-slate-500">
                Additional fields (current, GPS altitude, satellites, acceleration, gyroscope, orientation) are accepted when present. See{" "}
                <code className="rounded bg-white/5 border border-white/10 px-1 py-0.5 font-mono text-[10px]">types/telemetry.ts</code> for the full
                interface.
              </p>
              <div className="mt-4 rounded-xl bg-amber-500/10 border border-amber-500/20 px-3.5 py-3 flex gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="text-[11px] leading-4 text-amber-100">
                  <span className="font-semibold">Running locally.</span> For the best shared experience, host this dashboard once on your
                  ground station and open it from each team laptop over the local network.
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-white/5 bg-white/[0.02] px-5 py-4 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <div className="text-[12px] leading-5 text-slate-400">
            <span className="font-medium text-slate-200">Need to check link health in detail?</span> The dashboard includes a real-time
            packet monitor, event log, and ground station metrics for the operator.
          </div>
          <Link
            to="/gcs"
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-sky-500 text-white px-4 py-2 text-[12px] font-semibold hover:bg-sky-400 shrink-0"
          >
            Open Mission Control <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
          </Link>
        </section>
      </main>

      <footer className="border-t border-white/5 py-4">
        <div className="mx-auto max-w-[1280px] px-4 flex flex-col sm:flex-row gap-2 items-center justify-between text-[11px] tracking-wide text-slate-500">
          <span>Configured for team use — no individual accounts or personal dashboards.</span>
          <span className="font-mono text-[11px] text-slate-600">Shared mission data • CSV logging • Local deployment</span>
        </div>
      </footer>
    </div>
  );
}
