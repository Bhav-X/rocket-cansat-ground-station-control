/**
 * Packet monitor — protocol-level reception statistics and the raw packet table.
 */
import { useMemo, useState } from "react";
import { Radio, Download, Pause, Play, Search, Activity, AlertTriangle, Binary } from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import { Panel, Pill, Sparkline, Stat, fmtMissionTime, fmtUtcMs } from "@/gcs/components";
import { exportCsv } from "@/gcs/exportCsv";

export default function PacketLogTab() {
  const eng = useTelemetry();
  const { packets, visiblePackets, packetStats, stale, playback, settings } = eng;
  const [searchQuery, setSearchQuery] = useState("");

  const tableRows = useMemo(() => {
    const base = visiblePackets.slice(-500).reverse();
    if (!searchQuery.trim()) return base;
    const q = searchQuery.toLowerCase();
    return base.filter(
      (p) =>
        String(p.packetId).includes(q) ||
        p.state.toLowerCase().includes(q) ||
        p.altitude.toFixed(0).includes(q) ||
        String(p.rssi).includes(q),
    );
  }, [visiblePackets, searchQuery, eng.derivedKey]);

  // Packet arrival rate over the last 30 s. Recordings with only mission time
  // have no meaningful wall-clock stamps, so the replay clock is used instead.
  const rateHistory = useMemo(() => {
    if (packets.length < 3) return [];
    const axis = (p: (typeof packets)[number]) => (playback ? p.missionTime * 1000 : p.timestamp);
    const last = axis(packets[packets.length - 1]);
    const buckets = new Array(30).fill(0);
    // Walk backwards: the buffer is time-ordered, so the 30 s window is a short
    // scan even when history holds a million packets.
    for (let i = packets.length - 1; i >= 0; i--) {
      const age = (last - axis(packets[i])) / 1000;
      if (age > 30) break;
      if (age < 0) continue;
      const idx = 29 - Math.floor(age);
      if (idx >= 0 && idx < 30) buckets[idx]++;
    }
    return buckets;
  }, [packets, playback, eng.derivedKey]);

  // Link counters belong to the live radio, not to a replayed file.
  const received = playback ? packets.length : packetStats.received;

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        {[
          { label: "Received", value: received.toLocaleString(), sub: playback ? "packets in replay" : `${packetStats.valid.toLocaleString()} valid` },
          { label: "Invalid", value: playback ? "—" : packetStats.invalid.toLocaleString(), sub: playback ? "live link counter" : "parse failures", tone: !playback && packetStats.invalid > 0 ? "crit" : "default" },
          { label: "Duplicates", value: playback ? "—" : packetStats.duplicates.toLocaleString(), sub: playback ? "not measured in replay" : `${packetStats.outOfOrder} out of order`, tone: !playback && packetStats.duplicates > 0 ? "warn" : "default" },
          { label: "Gap loss", value: playback ? "—" : `${packetStats.lossPct.toFixed(1)}%`, sub: playback ? "not measured in replay" : `${packetStats.gapLost} missing ids`, tone: playback ? "default" : packetStats.lossPct > 5 ? "crit" : "ok" },
          { label: "Rate", value: packetStats.rateHz.toFixed(1), sub: "packets / second", tone: "info" },
          { label: "Link", value: playback ? "PLAYBACK" : stale ? "STALE" : eng.isSim ? "SIMULATED" : "LIVE", sub: playback ? "recorded" : eng.isSim ? "physics model" : eng.serialStatus === "connected" ? "serial radio" : "websocket", tone: playback ? "info" : stale ? "warn" : "ok" },
        ].map((s) => (
          <div key={s.label} className="gcs-panel rounded-lg px-3 py-2">
            <Stat
              label={s.label}
              value={s.value}
              sub={s.sub}
              size="lg"
              tone={(s.tone as any) ?? "default"}
            />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-8" title="Packet Rate (30 s)" icon={Activity} dense
          right={<span className="mono-num text-[10px] text-slate-500">{packetStats.rateHz.toFixed(2)} Hz · {packetStats.lastIntervalMs.toFixed(0)} ms interval · {packetStats.jitterMs.toFixed(0)} ms jitter</span>}>
          <div className="px-3 py-2">
            <Sparkline values={rateHistory} color="#38bdf8" height={64} strokeWidth={1.8} />
            <div className="mt-1 flex justify-between text-[8px] tracking-widest text-slate-600">
              <span>-30 s</span>
              <span>{Math.max(...rateHistory, 0)} pkt/s peak</span>
              <span>now</span>
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-4" title="Protocol Diagnostics" icon={Binary} dense>
          <div className="grid grid-cols-2 gap-2 p-2.5">
            <Stat label="Bytes in" value={playback ? "—" : (packetStats.bytesIn / 1024).toFixed(1)} unit="kB" size="sm" tone={playback ? "muted" : "default"} />
            <Stat label="Buffer" value={packets.length.toLocaleString()} unit={`/ ${(eng.bufferCapacity / 1000).toLocaleString()}k`} size="sm" />
            <Stat label="Frame size" value={playback || packetStats.valid === 0 ? "—" : (packetStats.bytesIn / Math.max(1, packetStats.valid)).toFixed(0)} unit="B" size="sm" tone="muted" />
            <Stat label="Last packet" value={playback ? "REC" : eng.timeSinceLastPacket === Infinity ? "—" : `${eng.timeSinceLastPacket.toFixed(1)}s`} size="sm" tone={stale ? "warn" : "default"} />
          </div>
        </Panel>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => eng.setIsLive(!eng.isLive)}
          className={`h-7 px-3 rounded text-[10px] font-bold tracking-widest flex items-center gap-1.5 ${eng.isLive ? "bg-emerald-500 text-white" : "bg-amber-500 text-[#1a1200]"}`}
        >
          {eng.isLive ? <><span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" /> LIVE</> : <><Pause className="h-3 w-3" /> PAUSED</>}
        </button>
        <button
          onClick={() => exportCsv(packets, settings.missionName)}
          className="h-7 px-3 rounded bg-white text-[#0a1430] text-[10px] font-bold tracking-widest flex items-center gap-1.5 hover:bg-zinc-100"
        >
          <Download className="h-3 w-3" /> EXPORT CSV
        </button>
        {!eng.isLive && (
          <span className="flex items-center gap-1 text-[9px] tracking-widest text-amber-300">
            <AlertTriangle className="h-3 w-3" /> VIEW FROZEN — INCOMING PACKETS STILL BUFFER
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <span className="mono-num text-[10px] text-slate-500">{packets.length.toLocaleString()} PKTS</span>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search packets…"
              className="h-7 w-44 rounded border border-white/10 bg-[#040a16] pl-7 pr-2 text-[11px] mono-num text-white placeholder:text-slate-600 focus:border-sky-400/40 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <Panel className="h-[calc(100vh-330px)] min-h-[280px]" title="Packet Monitor" icon={Radio} dense
        right={<Pill tone="info">{tableRows.length} SHOWN</Pill>}>
        <div className="h-full overflow-auto custom-scrollbar">
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[#0b1428]">
              <tr className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                <th className="px-2.5 py-2">UTC</th>
                <th className="px-2 py-2">PKT</th>
                <th className="px-2 py-2">SRC</th>
                <th className="px-2 py-2">PHASE</th>
                <th className="px-2 py-2 text-right">ALT</th>
                <th className="px-2 py-2 text-right">V/S</th>
                <th className="px-2 py-2 text-right">TEMP</th>
                <th className="px-2 py-2 text-right">VOLT</th>
                <th className="px-2 py-2 text-right">RSSI</th>
                <th className="px-2 py-2 text-center">STATUS</th>
              </tr>
            </thead>
            <tbody className="mono-num text-[11px]">
              {tableRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center">
                    <Radio className="mx-auto h-5 w-5 text-slate-600" />
                    <div className="mt-2 text-[10px] tracking-widest font-bold text-slate-500">
                      {searchQuery ? "NO MATCHING PACKETS" : "AWAITING TELEMETRY"}
                    </div>
                  </td>
                </tr>
              ) : (
                tableRows.map((p, i) => {
                  const age = (Date.now() - p.timestamp) / 1000;
                  const isStaleRow = !playback && age > 4;
                  const src = p.dataSource;
                  const srcTone =
                    src === "LIVE"
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                      : src === "SIMULATED"
                        ? "bg-amber-500/10 border-amber-500/20 text-amber-300"
                        : src === "RECORDED"
                          ? "bg-violet-500/10 border-violet-500/20 text-violet-300"
                          : "bg-zinc-800 border-white/10 text-slate-400";
                  return (
                    <tr key={`${p.packetId}-${p.timestamp}-${i}`} className={`border-b border-white/[0.04] hover:bg-white/[0.03] ${isStaleRow ? "opacity-60" : ""}`}>
                      <td className="whitespace-nowrap px-2.5 py-1 text-slate-300">{p.timestamp ? fmtUtcMs(p.timestamp) : fmtMissionTime(p.missionTime)}</td>
                      <td className="px-2 py-1 font-bold text-sky-300">{p.packetId.toString().padStart(5, "0")}</td>
                      <td className="px-2 py-1"><span className={`rounded border px-1 py-0.5 text-[8px] font-bold tracking-widest ${srcTone}`}>{src?.slice(0, 3) ?? "—"}</span></td>
                      <td className="px-2 py-1 text-[9px] font-bold tracking-widest text-slate-400">{p.state}</td>
                      <td className="px-2 py-1 text-right text-white">{p.altitude.toFixed(1)}</td>
                      <td className={`px-2 py-1 text-right ${p.verticalVelocity > 0 ? "text-emerald-300" : p.verticalVelocity < -1 ? "text-amber-300" : "text-slate-300"}`}>{p.verticalVelocity.toFixed(1)}</td>
                      <td className="px-2 py-1 text-right text-slate-300">{p.temperature.toFixed(1)}</td>
                      <td className={`px-2 py-1 text-right font-bold ${p.batteryVoltage < 7 ? "text-rose-400" : p.batteryVoltage < 7.4 ? "text-amber-300" : "text-emerald-300"}`}>{p.batteryVoltage.toFixed(2)}</td>
                      <td className={`px-2 py-1 text-right ${p.rssi < -80 ? "text-rose-400" : p.rssi < -70 ? "text-amber-300" : "text-white"}`}>{p.rssi.toFixed(0)}</td>
                      <td className="px-2 py-1 text-center">
                        <span className={`text-[9px] font-bold tracking-widest ${isStaleRow ? "text-slate-500" : p.batteryVoltage < 7 || p.rssi < -82 ? "text-amber-400" : "text-emerald-400"}`}>
                          ● {isStaleRow ? "STALE" : p.batteryVoltage < 7 ? "WARN" : "OK"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-white/10 bg-[#0a1430]/40 px-3 py-1.5">
          <span className="mono-num text-[10px] text-slate-500">
            Newest first · {tableRows.length} shown · {packets.length.toLocaleString()} buffered · full history exported to CSV
          </span>
          <button onClick={() => exportCsv(packets, settings.missionName)} className="text-[10px] font-bold tracking-widest text-sky-300 hover:text-sky-200">
            EXPORT ALL →
          </button>
        </div>
      </Panel>
    </div>
  );
}
