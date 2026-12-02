/**
 * Camera panel.
 *
 * Supports the stream types a CanSat ground station realistically exposes:
 *   • MJPEG / still-image HTTP endpoints via <img>
 *   • MP4 / WebM clips via <video>
 *   • A locally selected recording, time-synchronised with flight playback
 *
 * When no URL is configured the panel shows an explicit NO SIGNAL state — it
 * never renders fake imagery or pretends a feed exists.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Maximize2, Power, Upload, WifiOff, RotateCw, Film } from "lucide-react";
import { Pill, fmtMissionTime, fmtUtcMs } from "./components";

interface Props {
  url: string;
  status: "CONNECTED" | "NO SIGNAL";
  onStatusChange: (s: "CONNECTED" | "NO SIGNAL") => void;
  missionTime?: number;
  timestamp?: number;
  packetPlaying?: boolean;
  video?: { name: string; url: string } | null;
  onVideoChange?: (file: File | null) => void;
  /** Clip time = mission time + offset (seconds). */
  offset?: number;
  onOffsetChange?: (seconds: number) => void;
  /** Replay rate, so the clip plays at the same speed as the transport. */
  rate?: number;
  source?: "LIVE" | "RECORDED" | "SIM";
  className?: string;
  /** Height of the video area in px (default 260). */
  height?: number;
}

type StreamKind = "video" | "hls" | "image";

function kindOf(url: string): StreamKind {
  if (/\.(mp4|webm|ogv|mov|m4v)(\?|#|$)/i.test(url)) return "video";
  if (/\.m3u8(\?|#|$)/i.test(url)) return "hls";
  return "image";
}

export default function CameraPanel({
  url,
  status,
  onStatusChange,
  missionTime,
  timestamp,
  packetPlaying,
  video,
  onVideoChange,
  offset,
  onOffsetChange,
  rate = 1,
  source = "LIVE",
  className = "",
  height = 260,
}: Props) {
  const shellRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Fallback only: callers normally keep the alignment in the engine so it
  // survives tab switches.
  const [localOffset, setLocalOffset] = useState(0);
  const [duration, setDuration] = useState(0);
  const syncOffset = offset ?? localOffset;
  const changeOffset = onOffsetChange ?? setLocalOffset;
  const [stillTick, setStillTick] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const kind = useMemo(() => kindOf(url), [url]);
  const isStill = kind === "image" && /\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(url);
  const hasUrl = url.trim().length > 0;

  // Cache-bust still-image endpoints at 2 fps; MJPEG streams work untouched.
  useEffect(() => {
    if (!isStill || !hasUrl) return;
    const id = window.setInterval(() => setStillTick((t) => t + 1), 500);
    return () => window.clearInterval(id);
  }, [isStill, hasUrl]);

  // Keep a locally loaded clip locked to the flight playhead: scrub, pause,
  // resume and speed all come from the transport, never from the video clock.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !video || missionTime === undefined) return;
    const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
    const raw = missionTime + syncOffset;
    const target = Math.max(0, dur > 0 ? Math.min(raw, Math.max(0, dur - 0.05)) : raw);
    const inRange = dur === 0 || (raw >= 0 && raw <= dur + 0.5);
    if (Math.abs(v.playbackRate - Math.max(0.1, Math.min(16, rate))) > 0.01) {
      v.playbackRate = Math.max(0.1, Math.min(16, rate));
    }
    if (inRange && Math.abs(v.currentTime - target) > 0.35) {
      try {
        v.currentTime = target;
      } catch {
        /* seeking may fail before metadata loads */
      }
    }
    if (packetPlaying && inRange && v.paused) void v.play().catch(() => undefined);
    if ((!packetPlaying || !inRange) && !v.paused) v.pause();
  }, [missionTime, syncOffset, video, packetPlaying, rate, duration]);

  const clipTarget = missionTime === undefined ? 0 : Math.max(0, missionTime + syncOffset);
  const clipBefore = missionTime !== undefined && duration > 0 && missionTime + syncOffset < -0.5;
  const clipAfter = missionTime !== undefined && duration > 0 && missionTime + syncOffset > duration + 0.5;
  const clipInRange = !clipBefore && !clipAfter;

  const probe = () => {
    setConnecting(true);
    onStatusChange("NO SIGNAL");
    if (isStill || kind === "image") {
      const img = new Image();
      img.onload = () => {
        onStatusChange("CONNECTED");
        setConnecting(false);
      };
      img.onerror = () => {
        onStatusChange("NO SIGNAL");
        setConnecting(false);
      };
      img.src = `${url}${url.includes("?") ? "&" : "?"}_probe=${Date.now()}`;
    } else {
      window.setTimeout(() => setConnecting(false), 400);
    }
  };

  const goFullscreen = () => {
    const el = shellRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => undefined);
  };

  const showVideo = !!video;
  const liveImgSrc = hasUrl ? (isStill ? `${url}${url.includes("?") ? "&" : "?"}_t=${stillTick}` : url) : "";

  return (
    <div ref={shellRef} className={`gcs-panel rounded-lg overflow-hidden flex flex-col ${className}`}>
      <header className="gcs-panel-header px-3 py-1.5 flex items-center gap-2 shrink-0">
        <Camera className="w-3.5 h-3.5 text-sky-300/80" />
        <span className="text-[10px] tracking-[0.16em] font-bold text-slate-200/90 uppercase">Camera Feed</span>
        <span className="text-[9px] tracking-widest text-slate-500 mono-num hidden sm:inline">CAM-01</span>
        <div className="ml-auto flex items-center gap-1.5">
          <Pill tone={showVideo ? "record" : status === "CONNECTED" ? "ok" : "neutral"} dot>
            {showVideo ? "SYNC CLIP" : status === "CONNECTED" ? "LIVE" : hasUrl ? "NO SIGNAL" : "OFFLINE"}
          </Pill>
          {hasUrl && (
            <button
              onClick={probe}
              className="rounded border border-white/10 bg-white/5 p-1 text-slate-400 hover:text-slate-100"
              title="Test / reconnect camera"
            >
              <RotateCw className={`w-3 h-3 ${connecting ? "animate-spin" : ""}`} />
            </button>
          )}
          <button onClick={goFullscreen} className="rounded border border-white/10 bg-white/5 p-1 text-slate-400 hover:text-slate-100" title="Fullscreen">
            <Maximize2 className="w-3 h-3" />
          </button>
        </div>
      </header>

      <div className="relative bg-[#040911] overflow-hidden flex-1" style={{ minHeight: height }}>
        {/* Feed */}
        {showVideo ? (
          <video
            ref={videoRef}
            src={video!.url}
            className="absolute inset-0 h-full w-full object-contain bg-black"
            muted
            playsInline
            onLoadedData={() => onStatusChange("CONNECTED")}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              const d = Number.isFinite(el.duration) ? el.duration : 0;
              setDuration(d);
              if (missionTime !== undefined) {
                try {
                  el.currentTime = Math.max(0, Math.min(missionTime + syncOffset, Math.max(0, d - 0.05)));
                } catch {
                  /* metadata is loaded but seeking can still be refused */
                }
              }
            }}
            onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
            onError={() => onStatusChange("NO SIGNAL")}
          />
        ) : hasUrl && kind === "video" ? (
          <video
            ref={videoRef}
            src={url}
            className="absolute inset-0 h-full w-full object-contain bg-black"
            muted
            autoPlay
            loop
            playsInline
            onLoadedData={() => onStatusChange("CONNECTED")}
            onError={() => onStatusChange("NO SIGNAL")}
          />
        ) : hasUrl ? (
          <img
            ref={imgRef}
            key={isStill ? "still" : "stream"}
            src={liveImgSrc}
            alt="CanSat camera feed"
            className="absolute inset-0 h-full w-full object-contain"
            onLoad={() => onStatusChange("CONNECTED")}
            onError={() => onStatusChange("NO SIGNAL")}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 gcs-grid-bg">
            <div className="relative">
              <WifiOff className="w-7 h-7 text-slate-600" />
              <span className="absolute -inset-3 rounded-full border border-slate-700/40" />
            </div>
            <div className="text-[10px] tracking-[0.28em] font-bold text-slate-500">CAMERA NOT CONFIGURED</div>
            <div className="max-w-[240px] text-center text-[9px] leading-4 tracking-wide text-slate-600">
              Set a camera URL in System → Link configuration, or load a matching clip for recorded playback.
            </div>
          </div>
        )}

        {/* Footage does not cover the current playhead */}
        {showVideo && !clipInRange && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#040911]/85 px-4 text-center">
            <div>
              <div className="text-[10px] font-bold tracking-[0.22em] text-amber-300">
                {clipAfter ? "FOOTAGE ENDS BEFORE THIS FRAME" : "FOOTAGE STARTS AFTER THIS FRAME"}
              </div>
              <div className="mt-1 text-[9px] leading-4 text-slate-400">
                This clip covers {fmtMissionTime(Math.max(0, -syncOffset))} → {fmtMissionTime(Math.max(0, duration - syncOffset))} of the flight.
                {clipAfter ? " Increase OFFSET" : " Decrease OFFSET"} until the playhead falls inside it.
              </div>
            </div>
          </div>
        )}

        {/* Recording/offline overlay */}
        {hasUrl && status === "NO SIGNAL" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#040911]/70">
            <span className="rounded border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[10px] font-bold tracking-[0.24em] text-rose-300">
              NO SIGNAL
            </span>
          </div>
        )}

        {/* HUD frame */}
        <div className="pointer-events-none absolute inset-0">
          <span className="absolute left-2 top-2 h-3 w-3 border-l border-t border-sky-400/40" />
          <span className="absolute right-2 top-2 h-3 w-3 border-r border-t border-sky-400/40" />
          <span className="absolute bottom-2 left-2 h-3 w-3 border-b border-l border-sky-400/40" />
          <span className="absolute bottom-2 right-2 h-3 w-3 border-b border-r border-sky-400/40" />
          <div className="absolute left-3 top-3 flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${status === "CONNECTED" ? "bg-rose-500 animate-pulse" : "bg-slate-600"}`} />
            <span className="text-[8px] font-bold tracking-[0.2em] text-white/70">{status === "CONNECTED" ? "REC" : "STBY"}</span>
          </div>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded bg-black/45 px-2 py-0.5 mono-num text-[9px] tracking-widest text-white/70 backdrop-blur">
            {missionTime !== undefined ? fmtMissionTime(missionTime) : "--:--:--"} {timestamp ? `· ${fmtUtcMs(timestamp)} UTC` : ""}
          </div>
        </div>
      </div>

      <footer className="flex items-center gap-2 border-t border-white/[0.06] bg-[#081026]/70 px-2 py-1 shrink-0">
        <span className="text-[8px] tracking-[0.16em] text-slate-500 font-semibold">
          {showVideo ? video!.name.slice(0, 22) : hasUrl ? (kind === "image" ? (isStill ? "STILL ENDPOINT" : "MJPEG STREAM") : kind.toUpperCase()) : "NO SOURCE"}
        </span>
        <span className="text-[8px] tracking-widest text-slate-600 hidden sm:inline">{source === "RECORDED" ? "PLAYBACK" : source === "SIM" ? "SIM — NO REAL FEED" : "LIVE"}</span>
        {showVideo && missionTime !== undefined && (
          <span className="mono-num hidden text-[8px] tracking-widest text-slate-500 xl:inline" title="Mission time ⇄ clip time">
            {fmtMissionTime(missionTime)} ⇄ {clipTarget.toFixed(1)}s · {Math.max(0.1, Math.min(16, rate))}×
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {showVideo ? (
            <>
              <label className="flex items-center gap-1 text-[8px] tracking-widest text-slate-500" title="Clip second = mission second + offset">
                OFFSET
                <input
                  type="number"
                  value={syncOffset}
                  step={0.5}
                  onChange={(e) => changeOffset(Number(e.target.value) || 0)}
                  className="w-12 rounded border border-white/10 bg-[#040911] px-1 py-0.5 mono-num text-[9px] text-slate-200"
                />
                s
              </label>
              <button onClick={() => onVideoChange?.(null)} className="rounded border border-white/10 bg-white/5 p-1 text-slate-400 hover:text-rose-300" title="Detach clip">
                <WifiOff className="w-3 h-3" />
              </button>
            </>
          ) : (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onVideoChange?.(f);
                  e.target.value = "";
                }}
              />
              <button
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[8px] font-bold tracking-widest text-slate-400 hover:text-slate-100"
                title="Load a video clip recorded during the flight"
              >
                <Upload className="w-2.5 h-2.5" /> CLIP
              </button>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}

export function CameraPlaceholderNote() {
  return (
    <span className="flex items-center gap-1 text-[9px] tracking-widest text-slate-600">
      <Film className="w-3 h-3" /> Camera URL is configured in System → Link
      <Power className="w-3 h-3" />
    </span>
  );
}
