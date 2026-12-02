/**
 * Global playback transport. Visible on every tab while a recording is loaded,
 * so the operator can scrub the mission from anywhere in the station.
 */
import { Pause, Play, RotateCcw, Square, Gauge, Layers } from "lucide-react";
import { useTelemetry } from "./TelemetryContext";
import { Pill, fmtMissionTime } from "./components";
import { STATE_COLORS } from "@/types/telemetry";

const RATES = [0.25, 0.5, 1, 2, 5, 10, 25, 50];

export default function PlaybackBar() {
  const eng = useTelemetry();
  const pb = eng.playback;
  if (!pb) return null;

  const progress = pb.end > pb.start ? ((pb.playhead - pb.start) / (pb.end - pb.start)) * 100 : 0;
  const current = eng.latest;

  return (
    <div className="relative z-20 border-b border-violet-400/20 bg-[#0c0a20]/95 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-2 px-3 py-1.5 xl:px-4">
        <div className="flex items-center gap-1.5">
          <span className="flex h-5 items-center gap-1 rounded border border-violet-400/30 bg-violet-500/15 px-1.5 text-[9px] font-bold tracking-[0.16em] text-violet-200">
            <Layers className="h-3 w-3" /> PLAYBACK
          </span>
          <Pill tone="record" dot>
            {pb.playing ? "PLAYING" : "PAUSED"}
          </Pill>
        </div>

        <div className="flex items-center gap-0.5 rounded border border-white/10 bg-white/[0.04] p-0.5">
          <button onClick={eng.togglePlayback} className="rounded bg-violet-500 px-2 py-1 text-[#0b0718] hover:bg-violet-400" title={pb.playing ? "Pause" : "Play"}>
            {pb.playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
          <button onClick={eng.restartPlayback} className="rounded px-1.5 py-1 text-slate-400 hover:bg-white/10 hover:text-white" title="Restart">
            <RotateCcw className="h-3 w-3" />
          </button>
          <button onClick={eng.stopPlayback} className="rounded px-1.5 py-1 text-slate-400 hover:bg-white/10 hover:text-rose-300" title="Stop and return to live">
            <Square className="h-3 w-3" />
          </button>
        </div>

        <span className="mono-num text-[11px] font-bold text-white whitespace-nowrap">{fmtMissionTime(pb.playhead)}</span>

        <div className="relative min-w-[160px] flex-1">
          <input
            type="range"
            min={pb.start}
            max={pb.end}
            step={0.05}
            value={pb.playhead}
            onChange={(e) => eng.seekPlayback(Number(e.target.value))}
            className="gcs-range w-full"
            aria-label="Playback position"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-1">
            {(() => {
              const segs: Array<{ state: string; start: number; width: number }> = [];
              let cur: { state: string; start: number; end: number } | null = null;
              for (const p of pb.packets) {
                if (!cur || cur.state !== p.state) {
                  if (cur) segs.push({ state: cur.state, start: cur.start, width: cur.end - cur.start });
                  cur = { state: p.state, start: p.missionTime, end: p.missionTime };
                } else cur.end = p.missionTime;
              }
              if (cur) segs.push({ state: cur.state, start: cur.start, width: cur.end - cur.start });
              const total = Math.max(0.001, pb.end - pb.start);
              return segs.map((s, i) => (
                <span key={i} style={{ width: `${(s.width / total) * 100}%`, background: STATE_COLORS[s.state] ?? "#64748b", opacity: 0.65 }} />
              ));
            })()}
          </div>
          <span
            className="pointer-events-none absolute top-0 h-3 w-px bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)]"
            style={{ left: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>

        <span className="mono-num text-[10px] text-slate-500 whitespace-nowrap">{fmtMissionTime(pb.end)}</span>

        <div className="flex items-center gap-0.5 rounded border border-white/10 bg-white/[0.04] p-0.5">
          <Gauge className="mx-1 h-3 w-3 text-slate-500" />
          {RATES.map((r) => (
            <button
              key={r}
              onClick={() => eng.setPlaybackRate(r)}
              className={`rounded px-1 py-0.5 text-[9px] font-bold mono-num ${pb.rate === r ? "bg-white text-[#0b0718]" : "text-slate-400 hover:text-white"}`}
            >
              {r}×
            </button>
          ))}
        </div>

        <div className="hidden items-center gap-2 lg:flex">
          {eng.cameraVideo && (
            <Pill tone="neutral" >CAM {eng.cameraOffset > 0 ? "+" : ""}{eng.cameraOffset}s</Pill>
          )}
          <Pill tone="neutral">{pb.format}</Pill>
          <span className="mono-num text-[9px] text-slate-500">{pb.packets.length.toLocaleString()} PKT · {(pb.summary.sampleHz || 0).toFixed(1)} Hz</span>
          <span className="text-[9px] tracking-widest font-bold" style={{ color: STATE_COLORS[current?.state ?? "STANDBY"] ?? "#94a3b8" }}>
            {current?.state ?? "STANDBY"}
          </span>
        </div>
      </div>
    </div>
  );
}
