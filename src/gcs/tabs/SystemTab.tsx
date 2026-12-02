/**
 * System — link configuration, diagnostics, sensor availability and settings.
 */
import { useEffect, useState } from "react";
import {
  Cpu, Wifi, Radio, Camera, Satellite, Gauge, Activity, Database, Download,
  Settings2, Usb, RefreshCw, Unplug, CheckCircle2, AlertTriangle, Cable, Film,
} from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import { Panel, Pill, Readout, SensorRow, Stat, fmtNum } from "@/gcs/components";
import { exportCsv } from "@/gcs/exportCsv";

export default function SystemTab() {
  const eng = useTelemetry();
  const { settings, setSettings, latest, stale, packetStats, sensorHealth, isSim, simRunning, simSpeed } = eng;
  const [saved, setSaved] = useState(false);
  const [wsDraft, setWsDraft] = useState(settings.wsUrl);
  const [cameraDraft, setCameraDraft] = useState(settings.cameraUrl);

  useEffect(() => setWsDraft(settings.wsUrl), [settings.wsUrl]);
  useEffect(() => setCameraDraft(settings.cameraUrl), [settings.cameraUrl]);

  const applyLink = () => {
    setSettings({ ...settings, wsUrl: wsDraft.trim(), cameraUrl: cameraDraft.trim() });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1600);
  };

  const serialSupported = typeof navigator !== "undefined" && "serial" in navigator;

  return (
    <div className="space-y-2.5">
      {eng.playback && (
        <div className="flex items-center gap-2 rounded-lg border border-violet-400/25 bg-violet-500/10 px-3 py-2">
          <Film className="h-3.5 w-3.5 shrink-0 text-violet-300" />
          <span className="text-[10px] tracking-wide text-violet-100/85">
            RECORDED PLAYBACK ACTIVE — DATA SCREENS ARE DRIVEN BY {eng.playback.name}. LINK SETTINGS BELOW DO NOT AFFECT THE REPLAY.
          </span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {[
          { label: "Data source", value: eng.playback ? "RECORDED" : isSim ? "SIMULATION" : "LIVE LINK", sub: eng.playback ? "black-box file" : isSim ? "physics model" : "measured", tone: eng.playback ? "info" : isSim ? "warn" : "ok", icon: Database },
          { label: "WebSocket", value: eng.wsStatus.toUpperCase(), sub: settings.wsUrl.replace(/^wss?:\/\//, ""), tone: eng.wsStatus === "connected" ? "ok" : "neutral", icon: Wifi },
          { label: "Serial radio", value: eng.serialStatus.toUpperCase(), sub: eng.serialDetail, tone: eng.serialStatus === "connected" ? "ok" : "neutral", icon: Usb },
          { label: "Camera", value: eng.cameraVideo ? "CLIP" : eng.cameraStatus, sub: eng.cameraVideo ? "synced footage" : settings.cameraUrl ? "configured" : "not configured", tone: eng.cameraVideo || eng.cameraStatus === "CONNECTED" ? "ok" : "neutral", icon: Camera },
          { label: "GNSS", value: (latest?.gpsSatellites ?? 0) >= 4 ? "LOCKED" : "NO FIX", sub: `${latest?.gpsSatellites ?? 0} satellites`, tone: (latest?.gpsSatellites ?? 0) >= 4 ? "ok" : "warn", icon: Satellite },
        ].map((c) => (
          <div key={c.label} className="gcs-panel flex items-center gap-2.5 rounded-lg px-3 py-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]">
              <c.icon className="h-4 w-4 text-sky-300" />
            </div>
            <div className="min-w-0">
              <div className="text-[8px] font-semibold uppercase tracking-[0.14em] text-slate-500">{c.label}</div>
              <div className="truncate text-[12px] font-bold text-white">{c.value}</div>
              <div className="truncate text-[9px] text-slate-500">{c.sub}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-7" title="Ground Station Link" icon={Cable} dense
          right={<Pill tone={eng.playback ? "info" : isSim ? "warn" : eng.wsStatus === "connected" || eng.serialStatus === "connected" ? "ok" : "crit"} dot>
            {eng.playback ? "RECORDED REPLAY" : isSim ? "SIM MODE" : eng.wsStatus === "connected" || eng.serialStatus === "connected" ? "CONNECTED" : "NO LINK"}
          </Pill>}>
          <div className="space-y-2.5 p-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => eng.setIsSim(true)}
                className={`h-7 rounded border px-3 text-[10px] font-bold tracking-widest ${isSim ? "border-amber-400/40 bg-amber-500/15 text-amber-200" : "border-white/10 bg-white/5 text-slate-400 hover:text-white"}`}
              >
                SIMULATION
              </button>
              <button
                onClick={() => eng.setIsSim(false)}
                className={`h-7 rounded border px-3 text-[10px] font-bold tracking-widest ${!isSim ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200" : "border-white/10 bg-white/5 text-slate-400 hover:text-white"}`}
              >
                LIVE LINK
              </button>
              <button
                onClick={eng.reconnectLink}
                className="flex h-7 items-center gap-1 rounded border border-white/10 bg-white/5 px-2.5 text-[10px] font-bold tracking-widest text-slate-300 hover:text-white"
              >
                <RefreshCw className="h-3 w-3" /> RECONNECT
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Telemetry WebSocket URL</span>
                <input
                  value={wsDraft}
                  onChange={(e) => setWsDraft(e.target.value)}
                  onBlur={applyLink}
                  placeholder="ws://ground-station.local:8080/telemetry"
                  className="mt-1 w-full rounded border border-white/10 bg-[#040a16] px-2 py-1.5 mono-num text-[11px] text-white focus:border-sky-400/50 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Camera stream URL</span>
                <input
                  value={cameraDraft}
                  onChange={(e) => setCameraDraft(e.target.value)}
                  onBlur={applyLink}
                  placeholder="http://192.168.4.1:81/stream  (MJPEG / jpg / mp4)"
                  className="mt-1 w-full rounded border border-white/10 bg-[#040a16] px-2 py-1.5 mono-num text-[11px] text-white focus:border-sky-400/50 focus:outline-none"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[9px] tracking-widest text-slate-600">
              <span>{saved ? "SAVED" : "SETTINGS PERSIST LOCALLY IN THIS BROWSER"}</span>
              <span className="text-slate-700">·</span>
              <span>PACKETS: {"{…}"} JSON, JSON LINES OR key=value LINES</span>
            </div>

            <div className="rounded border border-white/[0.07] bg-white/[0.02] p-2.5">
              <div className="flex items-center gap-2">
                <Usb className="h-3.5 w-3.5 text-sky-300" />
                <span className="text-[10px] font-bold tracking-[0.14em] text-slate-300">DIRECT USB RADIO (WEB SERIAL)</span>
                <Pill tone={serialSupported ? "info" : "warn"}>{serialSupported ? "SUPPORTED" : "NOT AVAILABLE"}</Pill>
              </div>
              <p className="mt-1 text-[10px] leading-4 text-slate-500">
                Use Chrome or Edge on https/localhost to read the ground-station radio directly — no backend required. Expects newline-delimited
                JSON or <span className="mono-num text-slate-400">key=value</span> telemetry at the selected baud rate.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <select
                  value={eng.baudRate}
                  onChange={(e) => eng.setBaudRate(Number(e.target.value))}
                  className="h-7 rounded border border-white/10 bg-[#040a16] px-1.5 mono-num text-[10px] text-slate-200"
                >
                  {[9600, 19200, 38400, 57600, 115200, 230400].map((b) => (
                    <option key={b} value={b}>{b} baud</option>
                  ))}
                </select>
                <button
                  onClick={() => void eng.connectSerial()}
                  disabled={!serialSupported}
                  className="h-7 rounded bg-sky-500 px-2.5 text-[10px] font-bold tracking-widest text-[#04121a] hover:bg-sky-400 disabled:opacity-40"
                >
                  CONNECT RADIO
                </button>
                <button
                  onClick={() => void eng.disconnectSerial()}
                  className="flex h-7 items-center gap-1 rounded border border-white/10 bg-white/5 px-2 text-[10px] font-bold tracking-widest text-slate-300 hover:text-rose-300"
                >
                  <Unplug className="h-3 w-3" /> DISCONNECT
                </button>
                <span className="mono-num text-[9px] tracking-widest text-slate-500">{eng.serialDetail}</span>
              </div>
            </div>

            <div className="rounded border border-white/[0.07] bg-white/[0.02] px-2.5 py-2">
              <div className="text-[9px] font-bold tracking-[0.14em] text-slate-400">NO RADIO? USE THE LOCAL BRIDGE</div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <code className="rounded bg-[#040a16] px-2 py-1 mono-num text-[10px] text-sky-200">node bridge/ws-bridge.mjs --port 8080</code>
                <span className="text-[9px] text-slate-500">then pipe serial lines into stdin</span>
              </div>
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-5" title="Telemetry Health" icon={Cpu} dense>
          <div className="p-3">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Packets received" value={packetStats.received.toLocaleString()} size="md" sub={`${packetStats.valid.toLocaleString()} valid`} />
              <Stat label="Rate" value={packetStats.rateHz.toFixed(2)} unit="Hz" size="md" tone="info" sub={`${packetStats.lastIntervalMs.toFixed(0)} ms interval`} />
              <Stat label="Invalid frames" value={packetStats.invalid.toLocaleString()} size="md" tone={packetStats.invalid ? "crit" : "default"} sub="parse or CRC failures" />
              <Stat label="Packet loss" value={`${packetStats.lossPct.toFixed(1)}%`} size="md" tone={packetStats.lossPct > 5 ? "crit" : "ok"} sub={`${packetStats.gapLost} gaps · ${packetStats.duplicates} dup`} />
            </div>
            <div className="mt-2.5">
              <div className="flex items-center justify-between text-[9px] font-semibold tracking-widest text-slate-500">
                <span>HISTORY BUFFER</span>
                <span className="mono-num">{eng.packets.length.toLocaleString()} / {eng.bufferCapacity.toLocaleString()}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full border border-white/5 bg-zinc-800">
                <div className="h-full bg-gradient-to-r from-sky-400 to-emerald-400" style={{ width: `${Math.min(100, (eng.packets.length / eng.bufferCapacity) * 100)}%` }} />
              </div>
            </div>
            <div className="mt-2.5">
              <Readout
                rows={[
                  { k: "Active source", v: eng.playback ? "RECORDED PLAYBACK" : isSim ? `SIMULATION ${simSpeed}× (${simRunning ? "RUNNING" : "PAUSED"})` : eng.serialStatus === "connected" ? "WEB SERIAL" : "WEBSOCKET", tone: eng.playback ? "text-violet-300" : isSim ? "text-amber-300" : "text-emerald-300" },
                  { k: "Bytes received", v: `${(packetStats.bytesIn / 1024).toFixed(1)} kB` },
                  { k: "Jitter", v: `${packetStats.jitterMs.toFixed(0)} ms` },
                  { k: "Stale after", v: "3.5 s without a packet" },
                  { k: "Est. memory", v: `${((eng.packets.length * 0.25) / 1024).toFixed(1)} MB` },
                ]}
              />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button onClick={() => exportCsv(eng.packets, settings.missionName)} className="flex h-7 items-center gap-1 rounded bg-white px-2.5 text-[10px] font-bold tracking-widest text-[#0a1430] hover:bg-zinc-100">
                <Download className="h-3 w-3" /> EXPORT CSV
              </button>
              <button
                onClick={() => {
                  eng.clearAlerts();
                  eng.resetMission();
                }}
                className="h-7 rounded border border-white/10 bg-white/5 px-2.5 text-[10px] font-bold tracking-widest text-slate-400 hover:text-white"
              >
                CLEAR SESSION
              </button>
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-8" title="Subsystem Diagnostics" icon={Activity} dense
          right={<span className="text-[8px] tracking-widest text-slate-500">{sensorHealth.filter((s) => s.state === "OK").length}/{sensorHealth.length} HEALTHY</span>}>
          <div className="p-2">
            <SensorRow sensors={sensorHealth} />
            <div className="mt-2 overflow-auto custom-scrollbar">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                    <th className="px-2 py-1.5">Subsystem</th>
                    <th className="px-2 py-1.5">State</th>
                    <th className="px-2 py-1.5">Reading</th>
                    <th className="px-2 py-1.5">Source</th>
                  </tr>
                </thead>
                <tbody className="mono-num text-[11px]">
                  {sensorHealth.map((s) => (
                    <tr key={s.id} className="border-t border-white/[0.04]">
                      <td className="px-2 py-1.5 text-slate-300">{s.label}</td>
                      <td className="px-2 py-1.5">
                        <Pill tone={s.state === "OK" ? "ok" : s.state === "WARN" ? "warn" : s.state === "ERROR" ? "crit" : "neutral"}>{s.state}</Pill>
                      </td>
                      <td className="px-2 py-1.5 text-slate-400">{s.detail}</td>
                      <td className="px-2 py-1.5 text-slate-500">{s.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sensorHealth.some((s) => s.state === "ABSENT") && (
              <div className="mt-2 flex items-start gap-2 rounded border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span className="text-[10px] leading-4 text-slate-500">
                  ABSENT means the payload does not report that channel. The station never substitutes a synthetic value for a missing sensor.
                </span>
              </div>
            )}
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-4" title="Station Configuration" icon={Settings2} dense>
          <div className="space-y-2 p-3">
            {[
              { key: "teamName" as const, label: "TEAM NAME" },
              { key: "missionName" as const, label: "MISSION NAME" },
              { key: "groundStationName" as const, label: "GROUND STATION" },
            ].map((f) => (
              <label key={f.key} className="block">
                <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">{f.label}</span>
                <input
                  value={settings[f.key]}
                  onChange={(e) => setSettings({ ...settings, [f.key]: e.target.value })}
                  className="mt-1 w-full rounded border border-white/10 bg-[#040a16] px-2 py-1.5 mono-num text-[11px] text-white focus:border-sky-400/50 focus:outline-none"
                />
              </label>
            ))}
            <div className="grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2">
              <Stat label="Sensor snapshot" value={latest ? `${latest.gpsSatellites} SAT` : "—"} size="sm" icon={Satellite} />
              <Stat label="Battery" value={fmtNum(latest?.batteryVoltage, 2)} unit="V" size="sm" tone={(latest?.batteryVoltage ?? 9) < 7 ? "crit" : "default"} />
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[9px] tracking-widest text-slate-600">{stale ? "LINK STALE" : "LINK HEALTHY"}</span>
              <button
                onClick={() => {
                  localStorage.removeItem("gcs_settings_v1");
                  location.reload();
                }}
                className="h-6 rounded border border-white/10 bg-white/5 px-2 text-[9px] font-bold tracking-widest text-slate-400 hover:text-rose-300"
              >
                RESET SETTINGS
              </button>
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
        {[
          { icon: Radio, title: "WebSocket bridge", text: "The station connects to any ws:// endpoint that streams newline JSON frames or one JSON object per message. Reconnect uses exponential backoff (1s → 30s) and packet values freeze to STALE rather than resetting to zero." },
          { icon: Wifi, title: "Hosting limitation", text: "This build is a static Vite app: it can connect out to a WebSocket, but it cannot host one. The bridge (or your receiver) must expose a ws:// endpoint reachable from the browser — mixed-content rules mean an https page needs wss:// or a local tunnel." },
          { icon: Gauge, title: "Missing data policy", text: "Unknown fields are rejected per frame and counted as invalid, never invented. Optional sensors simply stay hidden until their channel appears in a packet." },
        ].map((c) => (
          <div key={c.title} className="gcs-panel rounded-lg px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-slate-300">
              <c.icon className="h-3.5 w-3.5 text-sky-300" /> {c.title.toUpperCase()}
            </div>
            <p className="mt-1 text-[10px] leading-4 text-slate-500">{c.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
