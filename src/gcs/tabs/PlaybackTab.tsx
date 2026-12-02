/**
 * Black box — import and replay a recorded flight.
 *
 * CSV and JSON recordings are normalised into the same packets the live link
 * produces, so every other tab replays with real, synchronised data rather
 * than a separate mock UI.
 */
import { useMemo, useRef, useState } from "react";
import {
  Upload, Film, Play, Pause, RotateCcw, Square, FileSpreadsheet, FileJson,
  AlertTriangle, CheckCircle2, Gauge, Timer, Target, Wind, Battery, Satellite, Route, Layers,
} from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import CameraPanel from "@/gcs/CameraPanel";
import { Meter, Panel, Pill, Readout, Stat, fmtClock, fmtMissionTime, fmtUtcMs } from "@/gcs/components";
import { STATE_COLORS } from "@/types/telemetry";

export default function PlaybackTab() {
  const eng = useTelemetry();
  const pb = eng.playback;
  const [dragOver, setDragOver] = useState(false);
  const [jump, setJump] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);

  const handleFile = (file?: File | null) => {
    if (file) void eng.loadRecording(file);
  };

  const recordingPhases = useMemo(() => {
    if (!pb) return [];
    const segs: Array<{ state: string; start: number; end: number }> = [];
    let cur: { state: string; start: number; end: number } | null = null;
    for (const p of pb.packets) {
      if (!cur || cur.state !== p.state) {
        if (cur) segs.push(cur);
        cur = { state: p.state, start: p.missionTime, end: p.missionTime };
      } else cur.end = p.missionTime;
    }
    if (cur) segs.push(cur);
    return segs;
  }, [pb]);

  const doJump = () => {
    const t = Number(jump);
    if (Number.isFinite(t)) {
      eng.seekPlayback(t);
      setJump("");
    }
  };

  const summary = pb?.summary ?? eng.sessionSummary;
  const canReplayBuffer = !pb && eng.packets.length > 4 && !!eng.sessionSummary;

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-7" title="Import Recorded Flight" icon={Upload} dense
          right={<Pill tone={pb ? "record" : "neutral"} dot>{pb ? "RECORDING LOADED" : "AWAITING FILE"}</Pill>}>
          <div className="p-3">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className={`flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition ${
                dragOver ? "border-violet-400/60 bg-violet-500/10" : "border-white/15 bg-white/[0.02]"
              }`}
            >
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-emerald-300/80" />
                <FileJson className="h-5 w-5 text-sky-300/80" />
              </div>
              <div className="mt-2 text-[11px] font-bold tracking-[0.18em] text-slate-300">DROP CSV / JSON RECORDING</div>
              <p className="mt-1 max-w-[420px] text-[10px] leading-4 text-slate-500">
                CSV exported by this station, a flight-computer log, or a JSON array of packets. Mission time is derived automatically
                when the file has only timestamps; phases are inferred when no state column exists.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.json,.jsonl,text/csv,application/json"
                  className="hidden"
                  onChange={(e) => {
                    handleFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  onClick={() => fileRef.current?.click()}
                  className="h-7 rounded bg-violet-500 px-3 text-[10px] font-bold tracking-widest text-[#0b0718] hover:bg-violet-400"
                >
                  CHOOSE FILE
                </button>
                {canReplayBuffer && (
                  <button
                    onClick={() => eng.startPlaybackFromPackets(eng.packets, `Session buffer · ${eng.settings.missionName}`)}
                    className="h-7 rounded border border-white/15 bg-white/5 px-3 text-[10px] font-bold tracking-widest text-slate-300 hover:text-white"
                    title="Replay the packets currently buffered in this session (for demonstrating playback without a file)"
                  >
                    REPLAY CURRENT BUFFER
                  </button>
                )}
              </div>
              {canReplayBuffer && (
                <div className="mt-2 text-[9px] tracking-widest text-slate-600">
                  BUFFER REPLAY IS LABELLED {eng.isSim ? "SIMULATED" : "LIVE-CAPTURED"} — IT IS NOT A REAL FLIGHT RECORD
                </div>
              )}
            </div>

            {eng.playbackError && (
              <div className="mt-2 flex items-start gap-2 rounded border border-rose-400/30 bg-rose-500/10 px-2.5 py-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                <div>
                  <div className="text-[10px] font-bold tracking-widest text-rose-200">IMPORT FAILED</div>
                  <div className="text-[10px] leading-4 text-rose-100/80">{eng.playbackError}</div>
                </div>
              </div>
            )}

            {pb && pb.warnings.length > 0 && (
              <div className="mt-2 rounded border border-amber-400/25 bg-amber-500/[0.07] px-2.5 py-2">
                <div className="text-[9px] font-bold tracking-widest text-amber-200">IMPORT NOTES</div>
                <ul className="mt-1 space-y-0.5">
                  {pb.warnings.map((w, i) => (
                    <li key={i} className="text-[10px] leading-4 text-amber-100/80">• {w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-5" title="Transport" icon={Film} dense
          right={pb ? <Pill tone={pb.playing ? "record" : "neutral"} dot>{pb.playing ? "PLAYING" : "PAUSED"}</Pill> : undefined}>
          <div className="p-3">
            {!pb ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Film className="h-6 w-6 text-slate-600" />
                <div className="mt-2 text-[10px] tracking-[0.2em] font-bold text-slate-500">NO RECORDING LOADED</div>
                <p className="mt-1 max-w-[300px] text-[10px] leading-4 text-slate-600">
                  Import a file to replay a previous flight across every dashboard panel — telemetry, graphs, ground track,
                  attitude, phase timeline and camera.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="rounded border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
                  <div className="truncate text-[11px] font-bold text-slate-200">{pb.name}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-[9px] tracking-widest text-slate-500">
                    <span>{pb.format}</span>
                    <span className="text-slate-700">·</span>
                    <span>{pb.packets.length.toLocaleString()} PACKETS</span>
                    <span className="text-slate-700">·</span>
                    <span>{pb.summary.sampleHz.toFixed(1)} Hz</span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button onClick={eng.togglePlayback} className="flex h-8 items-center gap-1.5 rounded bg-violet-500 px-3 text-[10px] font-bold tracking-widest text-[#0b0718] hover:bg-violet-400">
                    {pb.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {pb.playing ? "PAUSE" : "PLAY"}
                  </button>
                  <button onClick={eng.restartPlayback} className="flex h-8 items-center gap-1 rounded border border-white/10 bg-white/5 px-2 text-[10px] font-bold tracking-widest text-slate-300 hover:text-white">
                    <RotateCcw className="h-3 w-3" /> RESTART
                  </button>
                  <button onClick={eng.stopPlayback} className="flex h-8 items-center gap-1 rounded border border-white/10 bg-white/5 px-2 text-[10px] font-bold tracking-widest text-slate-300 hover:text-rose-300">
                    <Square className="h-3 w-3" /> STOP
                  </button>
                </div>

                <div>
                  <input
                    type="range"
                    min={pb.start}
                    max={pb.end}
                    step={0.05}
                    value={pb.playhead}
                    onChange={(e) => eng.seekPlayback(Number(e.target.value))}
                    className="gcs-range w-full"
                  />
                  <div className="mt-1 flex items-center justify-between mono-num text-[10px] text-slate-500">
                    <span>{fmtMissionTime(pb.playhead)}</span>
                    <span>{((pb.end - pb.start) > 0 ? ((pb.playhead - pb.start) / (pb.end - pb.start)) * 100 : 0).toFixed(1)}%</span>
                    <span>{fmtMissionTime(pb.end)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[9px] font-bold tracking-widest text-slate-500">SPEED</span>
                  {[0.25, 0.5, 1, 2, 5, 10, 25, 50].map((r) => (
                    <button
                      key={r}
                      onClick={() => eng.setPlaybackRate(r)}
                      className={`rounded px-1 py-0.5 text-[9px] font-bold mono-num ${pb.rate === r ? "bg-white text-[#0a1430]" : "bg-white/5 text-slate-400 hover:text-white"}`}
                    >
                      {r}×
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    value={jump}
                    onChange={(e) => setJump(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && doJump()}
                    placeholder="Jump to T+ seconds"
                    className="h-7 flex-1 rounded border border-white/10 bg-[#040a16] px-2 mono-num text-[10px] text-white placeholder:text-slate-600 focus:border-violet-400/50 focus:outline-none"
                  />
                  <button onClick={doJump} className="h-7 rounded border border-white/10 bg-white/5 px-2 text-[9px] font-bold tracking-widest text-slate-300 hover:text-white">
                    GO
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {recordingPhases.map((p, i) => (
                    <button
                      key={`${p.state}-${i}`}
                      onClick={() => eng.seekPlayback(p.start)}
                      className="flex items-center gap-1 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold tracking-widest text-slate-300 hover:text-white"
                      title={`Jump to ${p.state} at ${fmtMissionTime(p.start)}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-sm" style={{ background: STATE_COLORS[p.state] ?? "#64748b" }} />
                      {p.state}
                      <span className="mono-num text-slate-500">{fmtClock(p.start)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Panel>
      </div>

      <Panel className="col-span-12" title="Flight Footage" icon={Film} dense
        right={<Pill tone={eng.cameraVideo ? "record" : "neutral"} dot>{eng.cameraVideo ? "CLIP SYNCED TO PLAYHEAD" : "NO CLIP LOADED"}</Pill>}>
        <div className="p-3">
          {eng.cameraVideo ? (
            <CameraPanel
              url={eng.settings.cameraUrl}
              status={eng.cameraStatus}
              onStatusChange={eng.setCameraStatus}
              missionTime={pb?.playhead}
              timestamp={eng.latest?.timestamp}
              packetPlaying={pb ? pb.playing : false}
              video={eng.cameraVideo}
              onVideoChange={eng.setCameraVideo}
              offset={eng.cameraOffset}
              onOffsetChange={eng.setCameraOffset}
              rate={pb?.rate ?? 1}
              source="RECORDED"
              height={240}
            />
          ) : (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f && f.type.startsWith("video/")) eng.setCameraVideo(f);
              }}
              className="flex flex-col items-center justify-center rounded-lg border border-dashed border-white/15 bg-white/[0.02] px-4 py-5 text-center"
            >
              <Film className="h-5 w-5 text-violet-300/80" />
              <div className="mt-2 text-[11px] font-bold tracking-[0.18em] text-slate-300">DROP FLIGHT FOOTAGE</div>
              <p className="mt-1 max-w-[440px] text-[10px] leading-4 text-slate-500">
                Load the camera clip recorded during this flight (MP4 / WebM / MOV). It is seeked from the mission clock during replay — set
                OFFSET so clip second 0 lines up with T+00:00:00 (use a positive offset when the camera started before launch).
              </p>
              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                <input
                  ref={videoRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) eng.setCameraVideo(f);
                    e.target.value = "";
                  }}
                />
                <button
                  onClick={() => videoRef.current?.click()}
                  className="h-7 rounded border border-violet-400/30 bg-violet-500/15 px-3 text-[10px] font-bold tracking-widest text-violet-200 hover:bg-violet-500/25"
                >
                  CHOOSE VIDEO
                </button>
              </div>
              {!pb && (
                <div className="mt-2 text-[9px] tracking-widest text-slate-600">IMPORT A BLACK-BOX FILE ABOVE — THE CLIP THEN FOLLOWS ITS TIMELINE</div>
              )}
            </div>
          )}
          {eng.cameraVideo && (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[9px] tracking-widest text-slate-500">
              <span className="truncate">CLIP {eng.cameraVideo.name}</span>
              <span>OFFSET {eng.cameraOffset}s</span>
              <span>{pb ? `FOLLOWING ${fmtMissionTime(pb.playhead)} AT ${pb.rate}×` : "CLIP LOADED — IMPORT A RECORDING TO SYNC IT"}</span>
              <button
                onClick={() => eng.setCameraVideo(null)}
                className="ml-auto rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[8px] font-bold tracking-widest text-slate-400 hover:text-rose-300"
              >
                DETACH CLIP
              </button>
            </div>
          )}
        </div>
      </Panel>

      {summary && (
        <Panel title={pb ? "Recorded Mission Summary" : "Session Summary"} icon={Target} dense
          right={<Pill tone={pb ? "record" : eng.isSim ? "warn" : "ok"}>{pb ? "RECORDING" : eng.isSim ? "SIMULATED" : "LIVE SESSION"}</Pill>}>
          <div className="p-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Apogee" value={summary.apogee.toFixed(1)} unit="m" size="lg" tone="info" icon={Target} sub={`at ${fmtMissionTime(summary.apogeeTime)}`} />
              <Stat label="Duration" value={fmtClock(summary.duration)} size="lg" icon={Timer} sub={`${(summary.duration / 60).toFixed(1)} min`} />
              <Stat label="Max climb" value={summary.maxAscentVelocity.toFixed(1)} unit="m/s" size="lg" tone="ok" icon={Gauge} />
              <Stat label="Max descent" value={summary.maxDescentVelocity.toFixed(1)} unit="m/s" size="lg" tone="warn" icon={Gauge} />
              <Stat label="Ground range" value={summary.distanceM >= 1000 ? (summary.distanceM / 1000).toFixed(2) : summary.distanceM.toFixed(0)} unit={summary.distanceM >= 1000 ? "km" : "m"} size="lg" icon={Route} />
              <Stat label="Packets" value={summary.packets.toLocaleString()} size="lg" icon={Layers} sub={`${summary.sampleHz.toFixed(1)} Hz`} />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Temp range" value={summary.minTemperature !== null && summary.maxTemperature !== null ? `${summary.minTemperature.toFixed(1)} / ${summary.maxTemperature.toFixed(1)}` : "—"} unit="°C" size="sm" tone="muted" />
              <Stat label="Pressure range" value={summary.minPressure !== null && summary.maxPressure !== null ? `${summary.minPressure.toFixed(1)} / ${summary.maxPressure.toFixed(1)}` : "—"} unit="kPa" size="sm" tone="muted" />
              <Stat label="Min battery" value={summary.minBattery !== null ? summary.minBattery.toFixed(2) : "—"} unit="V" size="sm" icon={Battery} />
              <Stat label="GNSS lock" value={`${summary.gpsLockPct.toFixed(0)}%`} size="sm" icon={Satellite} />
              <Stat label="Mean RSSI" value={summary.avgRssi !== null ? summary.avgRssi.toFixed(0) : "—"} unit="dBm" size="sm" />
              <Stat label="Max wind" value={summary.maxWindSpeed !== null ? summary.maxWindSpeed.toFixed(1) : "—"} unit="m/s" size="sm" icon={Wind} />
            </div>

            <div className="mt-3 grid grid-cols-12 gap-3">
              <div className={recordingPhases.length > 0 ? "col-span-12 lg:col-span-7" : "hidden"}>
                <div className="mb-1 flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                  <span>Phase breakdown</span>
                  <span>{recordingPhases.length} segments</span>
                </div>
                <div className="flex h-3 w-full overflow-hidden rounded">
                  {recordingPhases.map((p, i) => (
                    <div
                      key={i}
                      className="h-full"
                      style={{
                        width: `${Math.max(0.5, ((p.end - p.start) / Math.max(0.001, (pb?.end ?? summary.end) - (pb?.start ?? summary.start))) * 100)}%`,
                        background: STATE_COLORS[p.state] ?? "#64748b",
                        opacity: 0.8,
                      }}
                      title={`${p.state}: ${fmtMissionTime(p.start)} → ${fmtMissionTime(p.end)}`}
                    />
                  ))}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                  {recordingPhases.map((p, i) => (
                    <span key={i} className="flex items-center gap-1 text-[9px] tracking-widest text-slate-500">
                      <span className="h-1.5 w-1.5 rounded-sm" style={{ background: STATE_COLORS[p.state] ?? "#64748b" }} />
                      {p.state} <span className="mono-num">{(p.end - p.start).toFixed(1)}s</span>
                    </span>
                  ))}
                </div>
              </div>
              <div className={recordingPhases.length > 0 ? "col-span-12 lg:col-span-5" : "col-span-12 lg:col-span-7"}>
                <Readout
                  rows={[
                    { k: "Recording", v: pb?.name ?? summary.name, tone: "text-slate-200" },
                    {
                      k: pb ? "Window" : "Session window",
                      v: pb
                        ? `${fmtUtcMs(pb.packets[0]?.timestamp)} → ${fmtUtcMs(pb.packets[pb.packets.length - 1]?.timestamp)}`
                        : `${fmtMissionTime(summary.start)} → ${fmtMissionTime(summary.end)}`,
                    },
                    { k: "Provenance", v: pb ? "RECORDED FLIGHT" : eng.isSim ? "SIMULATED SESSION" : "LIVE SESSION", tone: pb ? "text-violet-300" : eng.isSim ? "text-amber-300" : "text-emerald-300" },
                  ]}
                />
                <div className="mt-2">
                  <Meter value={pb ? ((pb.playhead - pb.start) / Math.max(0.001, pb.end - pb.start)) * 100 : 100} max={100} color="#a78bfa" height={3} />
                </div>
                {!pb && (
                  <p className="mt-2 text-[9px] leading-3 text-slate-500">
                    This summarises the current session buffer. Import a recording to get a recorded mission summary.
                  </p>
                )}
              </div>
            </div>
          </div>
        </Panel>
      )}

      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-7" title="Accepted File Formats" icon={FileJson} dense>
          <div className="space-y-2 p-3 text-[10px] leading-4 text-slate-400">
            <div>
              <div className="flex items-center gap-1.5 font-bold tracking-widest text-emerald-300"><FileSpreadsheet className="h-3 w-3" /> CSV</div>
              <p className="mt-0.5">
                Header row plus one row per packet. The station's own export is accepted directly; aliases such as
                <span className="mono-num text-slate-300"> alt, vspeed, temp, vbat, lat, lon, sats, wind_dir</span> are recognised. A
                <span className="mono-num text-slate-300"> mission_time</span> column is optional — timestamps are used when absent.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1.5 font-bold tracking-widest text-sky-300"><FileJson className="h-3 w-3" /> JSON</div>
              <p className="mt-0.5">
                An array of packet objects, <span className="mono-num text-slate-300">{`{"packets":[…]}`}</span>,
                <span className="mono-num text-slate-300"> {"{telemetry:[…]}"}</span>, or JSON Lines (one object per line). Canonical field
                names are in the README; optional channels (<span className="mono-num text-slate-300">humidity, ppm, windDirection, windSpeed</span>)
                light up the matching tabs automatically.
              </p>
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-5" title="Playback Behaviour" icon={CheckCircle2} dense>
          <ul className="space-y-1.5 p-3 text-[10px] leading-4 text-slate-400">
            {[
              "The recording is isolated from the live link: WebSocket / serial ingestion continues in the background but never mixes into the replay buffer.",
              "Charts reveal progressively as the playhead advances — they do not show the future of the recording.",
              "Ground track, phase timeline, attitude, sensor health and the camera overlay all follow the same mission-time clock.",
              "Load the footage here and it is seeked to the flight time on every screen that shows the camera — offset and speed included.",
              "Stopping playback restores the previous live/simulation state and the live buffer.",
            ].map((t) => (
              <li key={t} className="flex gap-1.5">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-violet-400" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
