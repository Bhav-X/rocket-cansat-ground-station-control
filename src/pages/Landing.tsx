import { motion } from "framer-motion";
import { Link } from "react-router";
import {
  Rocket,
  Activity,
  Gauge,
  Satellite,
  MapPinned,
  Radio,
  Settings2,
  Database,
  Download,
  Signal,
  Thermometer,
  Battery,
  Compass,
  Layers,
  Monitor,
  Wifi,
  ShieldCheck,
  Play,
  Timer,
  Cpu,
  Sparkles,
  ArrowRight,
  Check,
} from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";

const features = [
  {
    icon: Activity,
    title: "Live Telemetry Dashboard",
    desc: "Eight primary instruments — altitude, velocity, temperature, pressure, battery, signal, and GPS — updating in real time with stale-state handling and status indicators.",
  },
  {
    icon: Gauge,
    title: "Flight Analytics and Graphs",
    desc: "Eight synchronized time-series charts with selectable windows (30s to full mission), crosshair tooltips, and simultaneous multi-sensor comparison.",
  },
  {
    icon: Compass,
    title: "Attitude and Orientation",
    desc: "Roll, pitch, and yaw with an artificial horizon, altitude tape, and descent-profile strip — tuned for quick operator reads during flight.",
  },
  {
    icon: MapPinned,
    title: "GPS Track and Recovery",
    desc: "Flight-path trace, ground-station marker, live coordinates, satellite count, and distance readout for deployment through recovery.",
  },
  {
    icon: Database,
    title: "Packet Log and CSV Export",
    desc: "Every packet timestamped and buffered (up to 1,000,000) with full-column logging and one-click CSV export for post-flight analysis.",
  },
  {
    icon: Radio,
    title: "System Status and Events",
    desc: "Link health, battery, GPS lock, and signal strength alongside a live event feed and command console for operations and debugging.",
  },
];

const specs = [
  { label: "Altitude", unit: "m", src: "Barometer + GPS" },
  { label: "Vertical Velocity", unit: "m/s", src: "Derived + IMU" },
  { label: "Temperature", unit: "°C", src: "Onboard sensor" },
  { label: "Pressure", unit: "kPa", src: "Barometer" },
  { label: "Battery", unit: "V · A · %", src: "Power system" },
  { label: "Position", unit: "Lat / Lon", src: "GNSS receiver" },
  { label: "Acceleration", unit: "m/s²", src: "3-axis accelerometer" },
  { label: "Angular Rate", unit: "°/s", src: "3-axis gyroscope" },
  { label: "Orientation", unit: "Roll / Pitch / Yaw", src: "Flight computer" },
  { label: "Link", unit: "RSSI dBm", src: "Radio telemetry" },
];

function fmtMissionTime(s: number) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `T+ ${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export default function Landing() {
  const eng = useTelemetry();
  const latest = eng.latest;
  const stale = eng.stale;
  const linkOk = !stale && (eng.isSim || eng.wsStatus === "connected");
  const gpsOk = eng.conn.gps === "LOCKED";

  // derived live preview values
  const altStr = latest ? latest.altitude.toFixed(1) : "—";
  const velStr = latest ? latest.verticalVelocity.toFixed(2) : "—";
  const tmpStr = latest ? latest.temperature.toFixed(1) : "—";
  const batStr = latest ? latest.batteryVoltage.toFixed(2) : "—";
  const stateStr = latest?.state ?? "STANDBY";

  const recent = eng.packets.slice(-18);
  const maxAlt = Math.max(1, ...recent.map((p) => p.altitude));
  const bars = recent.length
    ? recent.slice(-11).map((p) => Math.max(10, Math.round((p.altitude / maxAlt) * 82)))
    : [18, 26, 34, 48, 62, 74, 82, 76, 64, 52, 44];

  // tiny GPS polyline from last 22 packets
  const gpsPts = (() => {
    const pts = eng.packets.slice(-22);
    if (pts.length < 3) return "10,48 24,42 36,28 52,16 68,22 78,34 84,40";
    const lats = pts.map((p) => p.latitude);
    const lons = pts.map((p) => p.longitude);
    let minLat = Math.min(...lats), maxLat = Math.max(...lats);
    let minLon = Math.min(...lons), maxLon = Math.max(...lons);
    const dLat = (maxLat - minLat) || 0.0008;
    const dLon = (maxLon - minLon) || 0.0008;
    // pad
    minLat -= dLat * 0.15; maxLat += dLat * 0.15;
    minLon -= dLon * 0.15; maxLon += dLon * 0.15;
    const dLat2 = maxLat - minLat || 0.001;
    const dLon2 = maxLon - minLon || 0.001;
    return pts.map((p) => {
      const x = ((p.longitude - minLon) / dLon2) * 78 + 10;
      const y = 48 - ((p.latitude - minLat) / dLat2) * 32;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
  })();

  const lastGps = eng.packets[eng.packets.length - 1];
  const lastXy = (() => {
    const parts = gpsPts.trim().split(" ");
    const last = parts[parts.length - 1]?.split(",").map(Number);
    if (!last || last.length < 2) return { x: 84, y: 40 };
    return { x: last[0], y: last[1] };
  })();

  return (
    <div className="min-h-screen bg-[#070b18] text-zinc-100 flex flex-col selection:bg-cyan-400/30">
      <div className="pointer-events-none fixed inset-0 gcs-grid-bg opacity-[0.10]" />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-sky-500/[0.05] via-transparent to-transparent" />

      {/* Top bar */}
      <header className="sticky top-0 z-30 backdrop-blur-xl bg-[#070d1e]/80 border-b border-white/[0.06]">
        <div className="mx-auto max-w-[1280px] px-4 h-[56px] flex items-center gap-3">
          <Link to="/" className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center shadow-[0_0_18px_rgba(56,189,248,0.35)] shrink-0">
              <Rocket className="w-[18px] h-[18px] text-white" />
            </div>
            <div className="hidden sm:block min-w-0 leading-none">
              <div className="text-[11px] font-bold tracking-[0.16em] text-white">CANSAT MISSION</div>
              <div className="text-[10px] tracking-[0.14em] font-semibold text-sky-300/80 mt-0.5">FLIGHT DATA AND ANALYTICS</div>
            </div>
          </Link>

          <span className="hidden lg:inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] border border-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" /> Internal team system · No accounts required
          </span>

          <div className="flex-1" />

          <nav className="hidden md:flex items-center gap-1 rounded-full bg-white/[0.04] border border-white/10 p-1">
            <a href="#capabilities" className="gcs-nav-pill rounded-full px-3.5 py-1.5 text-[12px] font-medium">
              Capabilities
            </a>
            <a href="#architecture" className="gcs-nav-pill rounded-full px-3.5 py-1.5 text-[12px] font-medium">
              How It Runs
            </a>
            <Link to="/control" className="gcs-nav-pill rounded-full px-3.5 py-1.5 text-[12px] font-medium inline-flex items-center gap-1.5">
              <Settings2 className="w-3.5 h-3.5" /> Control Centre
            </Link>
          </nav>

          <Link
            to="/gcs"
            className="inline-flex items-center gap-2 rounded-full bg-white text-[#070b18] px-4 py-2 text-[12px] font-semibold hover:bg-slate-100 shadow-sm"
          >
            <Monitor className="w-3.5 h-3.5" /> Open Mission Control
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-[1280px] px-4 pt-10 pb-8 lg:pt-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-6 items-start">
            <div className="lg:col-span-7 min-w-0">
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
              >
                <div className="inline-flex flex-wrap items-center gap-2 rounded-full bg-sky-500/10 border border-sky-500/20 px-3 py-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.6)] animate-pulse" />
                  <span className="text-[11px] font-semibold tracking-wide text-sky-100">Shared live dashboard for your team</span>
                  <span className="hidden sm:inline w-px h-3.5 bg-white/15" />
                  <span className="hidden sm:inline text-[11px] tracking-wide text-slate-300">Runs locally · Open on every team computer</span>
                </div>

                <h1 className="mt-5 text-[30px] sm:text-[38px] lg:text-[44px] font-semibold tracking-tight leading-[0.95] text-white">
                  The ground station your
                  <span className="bg-gradient-to-r from-sky-300 via-cyan-300 to-blue-400 bg-clip-text text-transparent"> CanSat mission </span>
                  actually operates from.
                </h1>

                <p className="mt-4 text-[14px] sm:text-[15px] leading-6 text-slate-400 max-w-[660px]">
                  Flight data, analytics, and data logging in a single, clean technical workspace. The whole team views the same live
                  telemetry, graphs, orientation, and packet history at once — without individual accounts or personal dashboards.
                </p>

                <div className="mt-6 flex flex-wrap gap-3">
                  <Link
                    to="/gcs"
                    className="inline-flex items-center gap-2 rounded-full bg-sky-500 px-5 py-3 text-[13px] font-semibold tracking-tight text-white hover:bg-sky-400 shadow-[0_8px_24px_rgba(14,165,233,0.25)]"
                  >
                    <Play className="w-4 h-4" /> Open Mission Control <ArrowRight className="w-4 h-4 opacity-80" />
                  </Link>
                  <Link
                    to="/control"
                    className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] border border-white/10 px-5 py-3 text-[13px] font-semibold tracking-tight text-white hover:bg-white/10"
                  >
                    <Settings2 className="w-4 h-4" /> Control Centre <span className="hidden sm:inline text-slate-400 font-normal">· Configuration and diagnostics</span>
                  </Link>
                </div>

                <div className="mt-6 flex flex-wrap gap-2 text-[11px] leading-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] border border-white/10 px-3 py-1.5 text-slate-300">
                    <Check className="w-3.5 h-3.5 text-emerald-300" /> Real-time WebSocket telemetry
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] border border-white/10 px-3 py-1.5 text-slate-300">
                    <Check className="w-3.5 h-3.5 text-emerald-300" /> Full simulation when hardware is offline
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] border border-white/10 px-3 py-1.5 text-slate-300">
                    <Check className="w-3.5 h-3.5 text-emerald-300" /> One-click CSV export of every packet
                  </span>
                </div>

                <div className="mt-8 grid grid-cols-3 gap-3 max-w-[560px]">
                  {[
                    { k: "Live Instruments", v: "8 primary", sub: "High-density readout" },
                    { k: "Graph Panels", v: "8 charts", sub: "Selectable time windows" },
                    { k: "Packet History", v: "1M buffer", sub: "Logged and exportable" },
                  ].map((s) => (
                    <div key={s.k} className="gcs-panel rounded-xl px-3.5 py-3">
                      <div className="text-[10px] tracking-[0.14em] font-semibold text-slate-500">{s.k.toUpperCase()}</div>
                      <div className="mt-1 text-[15px] font-semibold tracking-tight text-white">{s.v}</div>
                      <div className="text-[11px] leading-4 text-slate-500">{s.sub}</div>
                    </div>
                  ))}
                </div>
              </motion.div>
            </div>

            {/* Live preview card — now wired to shared telemetry */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.08 }}
              className="lg:col-span-5 min-w-0"
            >
              <div className="gcs-panel rounded-2xl overflow-hidden shadow-[0_20px_60px_rgba(2,6,23,0.6)]">
                <div className="px-4 py-3 flex items-center justify-between border-b border-white/[0.06] bg-white/[0.02]">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${linkOk ? "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.6)] animate-pulse" : "bg-amber-400"}`} />
                    <span className="text-[11px] font-semibold tracking-[0.14em] text-slate-200">MISSION CONTROL</span>
                    <span className="hidden sm:inline text-[10px] tracking-wide text-slate-500">· Live preview</span>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide border ${stale ? "bg-amber-500/15 border-amber-500/20 text-amber-200" : "bg-sky-500 text-white border-sky-500"}`}>
                    {stale ? "STALE" : linkOk ? "LIVE" : "IDLE"} · {stateStr}
                  </span>
                </div>

                <div className="p-3 bg-[#060d1e]">
                  {/* Live instrument strip */}
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { l: "ALTITUDE", v: altStr, u: "m" },
                      { l: "VELOCITY", v: velStr, u: "m/s" },
                      { l: "TEMPERATURE", v: tmpStr, u: "°C" },
                      { l: "BATTERY", v: batStr, u: "V" },
                    ].map((t) => (
                      <div key={t.l} className={`rounded-lg bg-white/[0.04] border px-2.5 py-2.5 transition ${stale ? "border-white/5 opacity-70" : "border-white/10"}`}>
                        <div className="text-[9px] tracking-[0.14em] font-semibold text-sky-200/70">{t.l}</div>
                        <div className={`mt-1 font-mono text-[13px] font-bold tracking-tight ${stale ? "text-slate-400" : "text-white"}`}>
                          {t.v} <span className="text-[10px] font-semibold tracking-wide text-slate-500">{t.u}</span>
                        </div>
                        <div className={`mt-1 h-1 rounded-full ${stale ? "bg-white/10" : "bg-sky-500/40"}`} style={{ width: t.l === "BATTERY" ? `${Math.max(18, Math.min(100, latest ? (latest.batteryPercentage / 100) * 100 : 62))}%` : latest ? `${Math.min(100, Math.max(18, (latest.altitude / 900) * 100))}%` : "78%" }} />
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 grid grid-cols-12 gap-3">
                    <div className="col-span-7 rounded-xl bg-[#0a1430] border border-white/10 overflow-hidden">
                      <div className="px-3 py-2 flex items-center justify-between border-b border-white/10">
                        <span className="text-[10px] tracking-[0.14em] font-bold text-sky-200 flex items-center gap-1.5">
                          <MapPinned className="w-3 h-3" /> FLIGHT PATH
                        </span>
                        <span className={`text-[10px] font-bold tracking-wide rounded-full px-2 py-0.5 border ${gpsOk ? "text-emerald-300 bg-emerald-500/10 border-emerald-500/20" : "text-amber-300 bg-amber-500/10 border-amber-500/20"}`}>
                          {gpsOk ? "LOCKED" : "NO FIX"}
                        </span>
                      </div>
                      <div className="h-[118px] relative">
                        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "linear-gradient(rgba(56,189,248,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.08) 1px, transparent 1px)", backgroundSize: "22px 22px" }} />
                        <svg viewBox="0 0 100 60" className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
                          <polyline fill="none" stroke="rgba(56,189,248,0.85)" strokeWidth="1.2" points={gpsPts} strokeLinecap="round" strokeLinejoin="round" style={{ filter: linkOk ? "drop-shadow(0 0 4px rgba(56,189,248,0.4))" : undefined }} />
                          <circle cx={lastXy.x} cy={lastXy.y} r="2.2" fill={stale ? "#94a3b8" : "#00e676"} stroke="white" strokeWidth="0.6" />
                          <circle cx="12" cy="48" r="1.4" fill="#fbbf24" stroke="white" strokeWidth="0.5" />
                        </svg>
                        <div className="absolute bottom-2 left-2 right-2 flex justify-between gap-2">
                          <span className="rounded-md bg-[#0a1430]/85 border border-white/10 px-2 py-1 font-mono text-[10px] text-white truncate">
                            {latest ? `${latest.latitude.toFixed(5)}° · ${latest.longitude.toFixed(5)}°` : "Awaiting fix · —"}
                          </span>
                          <span className="rounded-full bg-white text-[#0a1430] px-2 py-1 text-[10px] font-bold tracking-wide shrink-0">
                            {eng.packets.length.toLocaleString()} PTS
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="col-span-5 flex flex-col gap-3">
                      <div className="rounded-xl bg-[#0a1430] border border-white/10 overflow-hidden flex-1 flex flex-col">
                        <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between">
                          <span className="text-[10px] tracking-[0.14em] font-bold text-sky-200">ALTITUDE PROFILE</span>
                          <span className="font-mono text-[11px] font-bold text-white">
                            {latest ? latest.altitude.toFixed(0) : "—"}<span className="text-slate-500 text-[10px]"> m</span>
                          </span>
                        </div>
                        <div className="h-[56px] p-2 flex-1">
                          <div className="h-full rounded-lg bg-[#060d1e] border border-white/5 flex items-end gap-[2px] p-2">
                            {bars.map((h, i) => (
                              <span
                                key={i}
                                className={`flex-1 rounded-full transition-all duration-300 ${stale ? "bg-slate-600/60" : "bg-sky-400/90"}`}
                                style={{ height: `${h}%`, opacity: stale ? 0.5 : 0.92 - i * 0.02 }}
                              />
                            ))}
                          </div>
                        </div>
                        <div className="px-3 pb-2 grid grid-cols-3 text-center gap-1">
                          {[
                            ["ROLL", latest ? `${latest.roll > 0 ? "+" : ""}${latest.roll.toFixed(1)}°` : "—"],
                            ["PITCH", latest ? `${latest.pitch > 0 ? "+" : ""}${latest.pitch.toFixed(1)}°` : "—"],
                            ["YAW", latest ? `${latest.yaw.toFixed(0)}°` : "—"],
                          ].map(([k, v]) => (
                            <div key={k}>
                              <div className="text-[9px] tracking-wide font-semibold text-slate-500">{k}</div>
                              <div className="font-mono text-[11px] font-bold text-white truncate">{v}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="rounded-xl bg-sky-500 text-white px-3 py-2.5 flex items-center justify-between">
                        <span className="text-[11px] font-semibold tracking-wide flex items-center gap-1.5">
                          <Timer className="w-3.5 h-3.5" /> {latest ? fmtMissionTime(latest.missionTime) : "T+ 00:00"}
                        </span>
                        <span className="text-[11px] font-bold tracking-wide bg-white text-sky-600 rounded-full px-2 py-1">{stateStr}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {[
                      { k: "LINK", v: linkOk ? "CONNECTED" : stale ? "STALE" : "STANDBY", dot: linkOk ? "bg-emerald-400" : "bg-amber-400" },
                      { k: "PACKETS", v: `${eng.packets.length.toLocaleString()} · ${eng.packetRate.toFixed(1)} Hz`, dot: stale ? "bg-slate-500" : "bg-sky-400" },
                      { k: "EVENTS", v: `${eng.alerts.length} · ${eng.alerts[0]?.level ?? "Nominal"}`, dot: eng.alerts.some(a => a.level === "ERROR" || a.level === "CRITICAL") ? "bg-amber-400" : "bg-sky-400" },
                    ].map((r) => (
                      <div key={r.k} className="rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-2 flex items-center gap-2">
                        <span className={`w-1.5 h-1.5 rounded-full ${r.dot} shrink-0 ${r.k === "LINK" && linkOk ? "animate-pulse" : ""}`} />
                        <div className="min-w-0">
                          <div className="text-[9px] tracking-[0.14em] font-semibold text-slate-500 leading-none">{r.k}</div>
                          <div className="text-[11px] font-semibold tracking-tight text-white leading-none mt-1 truncate">{r.v}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="px-4 py-3 bg-white/[0.02] border-t border-white/5 flex items-center gap-2">
                  <Link to="/gcs" className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-white text-[#070b18] px-3.5 py-2 text-[12px] font-semibold hover:bg-slate-100">
                    Open live view <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link to="/control" className="rounded-full bg-white/5 border border-white/10 px-3.5 py-2 text-[12px] font-medium text-slate-200 hover:bg-white/10">
                    Control Centre
                  </Link>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-center gap-2 text-[11px] tracking-wide text-slate-500">
                <Sparkles className="w-3.5 h-3.5 text-sky-300" /> Same simulation and telemetry as Mission Control — shared, local, and live.
              </div>
            </motion.div>
          </div>
        </section>

        {/* Capabilities */}
        <section id="capabilities" className="mx-auto max-w-[1280px] px-4 py-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.04] border border-white/10 px-3 py-1">
                <Layers className="w-3.5 h-3.5 text-sky-300" />
                <span className="text-[11px] font-semibold tracking-wide text-slate-200">Complete operator toolkit</span>
              </div>
              <h2 className="mt-3 text-[22px] font-semibold tracking-tight text-white">Everything your team needs on one screen.</h2>
              <p className="mt-1.5 text-[13px] leading-5 text-slate-400 max-w-[680px]">
                Designed for the competition bench and the recovery field — dense but readable, reliable under pressure, and suited to a
                shared laptop monitor rather than a marketing dashboard.
              </p>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-[11px] tracking-wide text-slate-500">
              <Cpu className="w-3.5 h-3.5" /> No cloud dependency · Local deployment · Private by default
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {features.map((f) => (
              <div key={f.title} className="gcs-panel rounded-2xl p-5 flex flex-col gap-3 hover:border-sky-500/20 transition">
                <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center">
                  <f.icon className="w-4 h-4 text-sky-300" />
                </div>
                <div>
                  <h3 className="text-[13px] font-semibold tracking-tight text-white">{f.title}</h3>
                  <p className="mt-1.5 text-[12px] leading-5 text-slate-400">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Architecture / How it runs */}
        <section id="architecture" className="mx-auto max-w-[1280px] px-4 py-2">
          <div className="gcs-panel rounded-2xl overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-0">
              <div className="lg:col-span-7 p-6 lg:p-7">
                <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1">
                  <Wifi className="w-3.5 h-3.5 text-emerald-300" />
                  <span className="text-[11px] font-semibold tracking-wide text-emerald-100">Built for shared local use</span>
                </div>
                <h2 className="mt-3 text-[20px] font-semibold tracking-tight text-white">One mission, every screen in sync.</h2>
                <p className="mt-2 text-[13px] leading-6 text-slate-400">
                  Host the ground station once on your network — for example on the ground-station laptop or a Raspberry Pi at the field.
                  Every team member opens the same address and sees the same live telemetry. There are no individual accounts, invitations,
                  or personal dashboards to manage.
                </p>

                <div className="mt-5 rounded-xl bg-[#070b18] border border-white/10 p-4">
                  <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-sky-200">
                    <Radio className="w-3.5 h-3.5" /> SIGNAL PATH
                  </div>
                  <pre className="mt-3 font-mono text-[11px] leading-5 text-slate-300 whitespace-pre-wrap">
                    {`CanSat  →  Radio link (LoRa / XBee / Wi-Fi)\n        →  Ground receiver (ESP32 / Raspberry Pi / radio modem)\n        →  Bridge service (serial to WebSocket)\n        →  ${"ws://ground-station.local:8080/telemetry"}  →  Mission dashboard\n        →  Shared view on every team laptop and display`}
                  </pre>
                </div>

                <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { t: "Shared by Default", d: "Same packets, graphs, and status on every device." },
                    { t: "Local and Private", d: "Runs on your network. No external services required." },
                    { t: "No Accounts", d: "Open the dashboard and operate — ideal for field use." },
                  ].map((x) => (
                    <div key={x.t} className="rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-3">
                      <div className="text-[12px] font-semibold tracking-tight text-white">{x.t}</div>
                      <div className="mt-1 text-[12px] leading-5 text-slate-400">{x.d}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 lg:border-l border-white/[0.06] bg-white/[0.02] p-6 lg:p-7 flex flex-col gap-5">
                <div>
                  <h3 className="text-[13px] font-semibold tracking-tight text-white flex items-center gap-2">
                    <Settings2 className="w-4 h-4 text-slate-400" /> Control Centre
                  </h3>
                  <p className="mt-1.5 text-[12px] leading-5 text-slate-400">
                    The optional administration area is for setup and debugging — not for individual users. Configure the mission, telemetry
                    link, and camera feed, and review diagnostics without leaving the shared workflow.
                  </p>
                  <ul className="mt-3 space-y-2 text-[12px] leading-5 text-slate-300">
                    <li className="flex gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-300 mt-0.5 shrink-0" /> Mission name, team, and ground-station identity
                    </li>
                    <li className="flex gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-300 mt-0.5 shrink-0" /> WebSocket endpoint and camera stream URL
                    </li>
                    <li className="flex gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-300 mt-0.5 shrink-0" /> Display defaults, buffer usage, and health checks
                    </li>
                  </ul>
                  <Link to="/control" className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white text-[#070b18] px-4 py-2 text-[12px] font-semibold hover:bg-slate-100">
                    Open Control Centre <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 px-3.5 py-3 flex gap-2.5">
                  <Database className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="text-[11px] leading-4 text-amber-100">
                    <span className="font-semibold">Tip for team deployment.</span> Keep one machine as the source of truth for configuration
                    and open the dashboard from the same local address on every other device.
                  </div>
                </div>

                <div className="rounded-xl bg-[#070b18] border border-white/10 p-4">
                  <div className="text-[11px] font-semibold tracking-[0.14em] text-slate-400">ALSO INCLUDED</div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                    {[
                      ["Simulation Mode", "Realistic 180s flight profile"],
                      ["CSV Logging", "Every field, every packet"],
                      ["Time Windows", "30s · 60s · 5m · 10m · All"],
                      ["Stale Handling", "Link-lost banner + frozen state"],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-white/[0.04] border border-white/5 px-3 py-2.5">
                        <div className="text-[11px] font-semibold tracking-tight text-white">{k}</div>
                        <div className="text-[11px] leading-4 text-slate-500">{v}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Telemetry spec */}
        <section className="mx-auto max-w-[1280px] px-4 py-8">
          <div className="gcs-panel rounded-2xl overflow-hidden">
            <div className="px-6 py-5 flex flex-col lg:flex-row lg:items-center gap-4 border-b border-white/[0.06]">
              <div className="flex-1 min-w-0">
                <h2 className="text-[15px] font-semibold tracking-tight text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-300" /> Logged on every packet
                </h2>
                <p className="mt-1 text-[12px] leading-5 text-slate-400">
                  The same schema powers simulation, live telemetry, and exported files — so you can develop without hardware and switch to
                  the radio link without changing the interface.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#070b18] px-3 py-1.5 text-[11px] font-semibold">
                  <Download className="w-3.5 h-3.5" /> CSV export
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/10 px-3 py-1.5 text-[11px] font-medium text-slate-200">
                  <Signal className="w-3.5 h-3.5 text-sky-300" /> 10 Hz nominal
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px bg-white/5">
              {specs.map((s) => (
                <div key={s.label} className="bg-[#0a1430] px-4 py-4">
                  <div className="text-[10px] tracking-[0.14em] font-semibold text-slate-500">{s.label}</div>
                  <div className="mt-1 text-[12px] font-semibold tracking-tight text-white">{s.unit}</div>
                  <div className="text-[11px] leading-4 text-slate-500">{s.src}</div>
                </div>
              ))}
            </div>

            <div className="px-6 py-4 bg-white/[0.02] flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 border border-sky-500/20 px-3 py-1.5 text-sky-100">
                  <Thermometer className="w-3.5 h-3.5" /> Temperature
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] border border-white/10 px-3 py-1.5 text-slate-300">
                  <Battery className="w-3.5 h-3.5" /> Voltage · Current · %
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] border border-white/10 px-3 py-1.5 text-slate-300">
                  <Satellite className="w-3.5 h-3.5" /> GNSS · Alt · Sats
                </span>
              </div>
              <span className="text-[11px] tracking-wide text-slate-500 font-mono">types/telemetry.ts · CSV_HEADERS</span>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="mx-auto max-w-[1280px] px-4 pb-10">
          <div className="rounded-2xl border border-sky-500/20 bg-gradient-to-br from-sky-500/10 via-blue-500/10 to-cyan-500/10 p-[1px]">
            <div className="rounded-2xl bg-[#0a1430] px-6 py-7 sm:px-8 sm:py-8 flex flex-col lg:flex-row gap-6 lg:items-center justify-between">
              <div className="min-w-0">
                <h2 className="text-[18px] font-semibold tracking-tight text-white">Ready when your team is.</h2>
                <p className="mt-1.5 text-[13px] leading-6 text-slate-400 max-w-[640px]">
                  Open Mission Control to monitor the flight, or step into the Control Centre to configure the system and verify the link
                  before launch. The site is ready to run locally today and connect to real hardware when you are.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 shrink-0">
                <Link to="/gcs" className="inline-flex items-center gap-2 rounded-full bg-sky-500 px-5 py-3 text-[13px] font-semibold text-white hover:bg-sky-400">
                  Open Mission Control <ArrowRight className="w-4 h-4" />
                </Link>
                <Link to="/control" className="inline-flex items-center gap-2 rounded-full bg-white text-[#070b18] px-5 py-3 text-[13px] font-semibold hover:bg-slate-100">
                  <Settings2 className="w-4 h-4" /> Control Centre
                </Link>
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-col sm:flex-row gap-2 items-center justify-between text-[11px] tracking-wide text-slate-500">
            <span>Clean, technical, and premium — designed for dense, reliable operations on a laptop monitor.</span>
            <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-slate-600">
              <Monitor className="w-3.5 h-3.5" /> Shared dashboard · CSV logging · Local deployment
            </span>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/5 py-5">
        <div className="mx-auto max-w-[1280px] px-4 flex flex-col sm:flex-row gap-2 items-center justify-between text-[11px] tracking-wide text-slate-500">
          <span>© {new Date().getFullYear()} CanSat Mission — Flight Data and Analytics</span>
          <span className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> Internal team use
            </span>
            <span className="hidden sm:inline text-white/10">•</span>
            <Link to="/gcs" className="text-sky-300 hover:text-sky-200 font-medium">
              Mission Control →
            </Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
