/**
 * Serial Monitor Tab — Microcontroller/firmware/hardware debugging.
 * Separate from the Packet Log which is for telemetry protocol debugging.
 */
import { useState, useMemo, useRef, useEffect } from "react";
import {
  Radio, Trash2, Pause, Play, Search, Wifi, WifiOff,
  Info, AlertTriangle, AlertCircle, Terminal,
} from "lucide-react";
import type { SerialMessage, SerialLevel } from "@/types/telemetry";

interface Props {
  serialMessages: SerialMessage[];
  clearSerial: () => void;
  serialConnected: boolean;
}

const LEVEL_COLORS: Record<SerialLevel, string> = {
  INFO: "text-cyan-300",
  WARN: "text-amber-300",
  ERROR: "text-[#ff3d57]",
  RAW: "text-zinc-300",
};

const LEVEL_ICON: Record<SerialLevel, typeof Info> = {
  INFO: Info,
  WARN: AlertTriangle,
  ERROR: AlertCircle,
  RAW: Terminal,
};

export default function SerialMonitorTab({ serialMessages, clearSerial, serialConnected }: Props) {
  const [filter, setFilter] = useState<SerialLevel | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [paused, setPaused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    let msgs = serialMessages;
    if (filter !== "ALL") msgs = msgs.filter(m => m.level === filter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      msgs = msgs.filter(m =>
        m.message.toLowerCase().includes(q) ||
        m.source.toLowerCase().includes(q)
      );
    }
    return msgs;
  }, [serialMessages, filter, searchQuery]);

  // Auto-scroll
  useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [filtered.length, autoScroll]);

  return (
    <div className="space-y-3">
      {/* Controls */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <button onClick={() => setPaused(!paused)} className={`h-7 px-3 rounded text-[11px] font-bold tracking-widest flex items-center gap-1.5 transition ${paused ? "bg-amber-500 text-[#1a1200]" : "bg-emerald-500 text-white"}`}>
            {paused ? <><Pause className="w-3 h-3" /> PAUSED</> : <><Play className="w-3 h-3" /> RUNNING</>}
          </button>
          <button onClick={() => setAutoScroll(!autoScroll)} className={`h-7 px-2.5 rounded border text-[11px] font-bold tracking-widest transition ${autoScroll ? "bg-cyan-500/15 border-cyan-500/30 text-cyan-300" : "bg-white/5 border-white/10 text-zinc-400"}`}>
            SCROLL
          </button>
          <button onClick={clearSerial} className="h-7 px-2.5 rounded bg-white/5 border border-white/10 text-[11px] font-bold tracking-widest text-zinc-400 hover:bg-white/10 flex items-center gap-1">
            <Trash2 className="w-3 h-3" /> CLEAR
          </button>
        </div>

        <div className="flex items-center gap-1">
          {(["ALL", "INFO", "WARN", "ERROR", "RAW"] as const).map(level => (
            <button
              key={level}
              onClick={() => setFilter(level)}
              className={`px-2 py-1 rounded text-[10px] font-bold tracking-widest ${filter === level ? "bg-white text-[#0a1430]" : "bg-white/5 border border-white/10 text-zinc-400 hover:text-white"}`}
            >
              {level}
            </button>
          ))}
        </div>

        <div className="flex-1" />

        <div className="flex items-center gap-2">
          <span className={`text-[10px] tracking-widest font-bold flex items-center gap-1.5 ${serialConnected ? "text-emerald-300" : "text-zinc-500"}`}>
            {serialConnected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {serialConnected ? "SERIAL CONNECTED" : "SERIAL DISCONNECTED"}
          </span>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search messages..."
              className="h-7 w-40 bg-[#060d1e] border border-white/10 rounded pl-7 pr-2 text-[11px] mono-num text-white focus:border-cyan-400/40 focus:outline-none placeholder:text-zinc-600"
            />
          </div>
        </div>
      </div>

      {/* Serial output */}
      <div className="gcs-panel rounded-lg overflow-hidden" style={{ height: "calc(100vh - 260px)", minHeight: 300 }}>
        <div className="overflow-auto custom-scrollbar h-full bg-[#040a18]" ref={containerRef}>
          {filtered.length === 0 ? (
            <div className="p-8 text-center">
              <Terminal className="w-6 h-6 text-zinc-600 mx-auto" />
              <div className="text-[11px] tracking-widest font-bold text-zinc-500 mt-2">NO SERIAL MESSAGES</div>
              <div className="text-[10px] text-zinc-600 mt-1">Messages from the ground station and simulation engine appear here</div>
            </div>
          ) : (
            <div className="p-2 space-y-px mono-num text-[11px]">
              {filtered.map((m) => {
                const Icon = LEVEL_ICON[m.level];
                return (
                  <div key={m.id} className="flex items-start gap-2 px-2 py-1 hover:bg-white/[0.02] rounded">
                    <span className="text-zinc-600 whitespace-nowrap shrink-0">{m.timeStr}</span>
                    <Icon className={`w-3 h-3 shrink-0 mt-0.5 ${LEVEL_COLORS[m.level]}`} />
                    <span className="text-zinc-500 shrink-0 w-12 text-right">{m.source}</span>
                    <span className={`${LEVEL_COLORS[m.level]} break-all`}>{m.message}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="px-3 py-1.5 flex items-center justify-between border-t border-white/10 bg-[#0a1430]/60">
          <span className="text-[10px] mono-num text-zinc-500">{filtered.length} / {serialMessages.length} messages</span>
          <span className="text-[10px] mono-num text-zinc-500">Buffer capped at 500</span>
        </div>
      </div>
    </div>
  );
}
