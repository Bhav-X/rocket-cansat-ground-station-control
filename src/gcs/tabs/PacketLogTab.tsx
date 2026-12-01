/**
 * Packet Log Tab — Telemetry protocol/data debugging.
 * Preserved from existing packet monitor functionality.
 */
import { useState, useMemo, useRef, useEffect } from "react";
import { Radio, Download, Pause, Play, Trash2, Search } from "lucide-react";
import type { TelemetryPacket } from "@/types/telemetry";
import { fmtMissionTime, stateColor } from "../components";
import { exportCsv } from "@/gcs/exportCsv";

interface Props {
  packets: TelemetryPacket[];
  visiblePackets: TelemetryPacket[];
  isLive: boolean;
  setIsLive: (v: boolean) => void;
  missionName: string;
  packetRate: number;
  stale: boolean;
}

export default function PacketLogTab({ packets, visiblePackets, isLive, setIsLive, missionName, packetRate, stale }: Props) {
  const [searchQuery, setSearchQuery] = useState("");
  const tableRef = useRef<HTMLDivElement>(null);

  const tableRows = useMemo(() => {
    const base = visiblePackets.slice(-500).reverse();
    if (!searchQuery.trim()) return base;
    const q = searchQuery.toLowerCase();
    return base.filter(p =>
      String(p.packetId).includes(q) ||
      p.state.toLowerCase().includes(q) ||
      p.altitude.toFixed(0).includes(q) ||
      String(p.rssi).includes(q)
    );
  }, [visiblePackets, searchQuery]);

  return (
    <div className="space-y-3">
      {/* Controls */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <button onClick={() => setIsLive(!isLive)} className={`h-7 px-3 rounded text-[11px] font-bold tracking-widest flex items-center gap-1.5 transition ${isLive ? "bg-emerald-500 text-white" : "bg-amber-500 text-[#1a1200]"}`}>
            {isLive ? <><span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> LIVE</> : <><Pause className="w-3 h-3" /> PAUSED</>}
          </button>
          <button onClick={() => exportCsv(packets, missionName)} className="h-7 px-3 rounded bg-white text-[#0a1430] text-[11px] font-bold tracking-widest flex items-center gap-1.5 hover:bg-zinc-100">
            <Download className="w-3.5 h-3.5" /> EXPORT CSV
          </button>
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <span className="text-[10px] mono-num text-zinc-500">{packets.length.toLocaleString()} PKTS • {packetRate.toFixed(1)} Hz</span>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search packets..."
              className="h-7 w-40 bg-[#060d1e] border border-white/10 rounded pl-7 pr-2 text-[11px] mono-num text-white focus:border-cyan-400/40 focus:outline-none placeholder:text-zinc-600"
            />
          </div>
        </div>
      </div>

      {/* Packet table */}
      <div className="gcs-panel rounded-lg overflow-hidden flex flex-col" style={{ height: "calc(100vh - 260px)", minHeight: 300 }}>
        <div className="overflow-auto flex-1 custom-scrollbar" ref={tableRef}>
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[#0f1a2e] border-b border-white/10">
              <tr className="text-[10px] tracking-[0.12em] font-bold text-zinc-400">
                <th className="px-2.5 py-2 font-semibold whitespace-nowrap">TIME</th>
                <th className="px-2 py-2 font-semibold">PKT</th>
                <th className="px-2 py-2 font-semibold">SOURCE</th>
                <th className="px-2 py-2 font-semibold">STATE</th>
                <th className="px-2 py-2 font-semibold text-right">ALT</th>
                <th className="px-2 py-2 font-semibold text-right">VEL</th>
                <th className="px-2 py-2 font-semibold text-right">TEMP</th>
                <th className="px-2 py-2 font-semibold text-right">VOLT</th>
                <th className="px-2 py-2 font-semibold text-right">RSSI</th>
                <th className="px-2 py-2 font-semibold text-center">STATUS</th>
              </tr>
            </thead>
            <tbody className="mono-num text-[11px]">
              {tableRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center">
                    <Radio className="w-5 h-5 text-zinc-600 mx-auto" />
                    <div className="text-[11px] tracking-widest font-bold text-zinc-500 mt-2">
                      {searchQuery ? "NO MATCHING PACKETS" : "AWAITING TELEMETRY"}
                    </div>
                  </td>
                </tr>
              ) : (
                tableRows.map((p) => {
                  const age = (Date.now() - p.timestamp) / 1000;
                  const isStaleRow = age > 4;
                  const dsBadge = p.dataSource === "LIVE" ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                    : p.dataSource === "SIMULATED" ? "bg-amber-500/10 border-amber-500/20 text-amber-300"
                    : p.dataSource === "PREDICTED" ? "bg-sky-500/10 border-sky-500/20 text-sky-300"
                    : "bg-zinc-800 border-white/10 text-zinc-400";
                  return (
                    <tr key={p.packetId} className={`border-b border-white/[0.04] hover:bg-white/[0.03] ${p.packetId % 2 === 0 ? "bg-white/[0.015]" : ""} ${isStaleRow ? "opacity-60" : ""}`}>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-zinc-300">
                        {new Date(p.timestamp).toLocaleTimeString("en-GB", { hour12: false })}
                        <span className="text-zinc-600">.{String(p.timestamp % 1000).padStart(3, "0")}</span>
                      </td>
                      <td className="px-2 py-1.5 text-cyan-300 font-bold">{p.packetId.toString().padStart(4, "0")}</td>
                      <td className="px-2 py-1.5"><span className={`text-[9px] tracking-widest font-bold px-1.5 py-0.5 rounded border ${dsBadge}`}>{p.dataSource?.slice(0, 3) ?? "—"}</span></td>
                      <td className="px-2 py-1.5">
                        <span className={`text-[10px] tracking-widest font-bold px-1.5 py-0.5 rounded border ${
                          p.state === "LAUNCH" || p.state === "ASCENT" ? "bg-cyan-500/10 border-cyan-500/20 text-cyan-300"
                          : p.state === "APOGEE" ? "bg-violet-500/10 border-violet-500/20 text-violet-300"
                          : p.state === "DESCENT" ? "bg-amber-500/10 border-amber-500/20 text-amber-300"
                          : p.state === "LANDED" ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                          : "bg-zinc-800 border-white/10 text-zinc-400"
                        }`}>{p.state}</span>
                      </td>
                      <td className="px-2 py-1.5 text-right text-white">{p.altitude.toFixed(1)}</td>
                      <td className={`px-2 py-1.5 text-right ${p.verticalVelocity > 0 ? "text-emerald-300" : p.verticalVelocity < -1 ? "text-amber-300" : "text-zinc-300"}`}>
                        {p.verticalVelocity.toFixed(1)}
                      </td>
                      <td className="px-2 py-1.5 text-right text-zinc-300">{p.temperature.toFixed(1)}</td>
                      <td className={`px-2 py-1.5 text-right font-bold ${p.batteryVoltage < 7.0 ? "text-red-400" : p.batteryVoltage < 7.4 ? "text-amber-300" : "text-emerald-300"}`}>
                        {p.batteryVoltage.toFixed(2)}
                      </td>
                      <td className={`px-2 py-1.5 text-right ${p.rssi < -80 ? "text-red-400" : p.rssi < -70 ? "text-amber-300" : "text-white"}`}>
                        {p.rssi.toFixed(0)}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <span className={`inline-flex items-center gap-1 text-[10px] tracking-widest font-bold ${isStaleRow ? "text-zinc-500" : p.batteryVoltage < 7.0 || p.rssi < -82 ? "text-amber-400" : "text-emerald-400"}`}>
                          ● {isStaleRow ? "STALE" : p.batteryVoltage < 7.0 ? "WARN" : "OK"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-3 py-2 flex items-center justify-between border-t border-white/10 bg-[#0a1430]/40 shrink-0">
          <span className="text-[10px] mono-num text-zinc-500">
            Newest first • {tableRows.length} shown • {packets.length.toLocaleString()} total • Full history kept for CSV
          </span>
          <button onClick={() => exportCsv(packets, missionName)} className="text-[11px] tracking-widest font-bold text-cyan-300 hover:text-cyan-200">
            EXPORT ALL →
          </button>
        </div>
      </div>
    </div>
  );
}
