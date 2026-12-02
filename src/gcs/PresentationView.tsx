/**
 * Presentation mode — the screen you project at a demonstration.
 * Only mission-critical information; no debug panels, no configuration.
 */
import { useEffect, useState } from "react";
import {
  Activity, Battery, Camera, ChevronLeft, Gauge, Radio, Satellite, Signal,
  Thermometer, Timer, Wind, FlaskConical,
} from "lucide-react";
import { useTelemetry } from "./TelemetryContext";
import CameraPanel from "./CameraPanel";
import { Meter, PhaseTimeline, Pill, Sparkline, StateBadge } from "./presentationBits";
import { fmtMissionTime, fmtNum, stateColor } from "./components";
import GroundTrack from "./GroundTrack";
import { ALTITUDE_GRAPH } from "./graphConfigs";
import { TelemetryGraph } from "./components";

export default function PresentationView({ onExit }: { onExit: () => void }) {
  const eng = useTelemetry();
  const { latest, packets, settings, phases, sensorHealth, playback, isSim, stale, windStats, ppmStats } = eng;
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onExit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExit]);

  const phase = latest?.state ?? "STANDBY";
  const linkOk = playback ? true : isSim ? !stale : eng.wsStatus === "connected" && !stale;
  const gpsOk = (latest?.gpsSatellites ?? 0) >= 4;
  const altHistory = packets.slice(-150).map((p) => p.altitude);
  const expected = eng.flightPlan.mission.expectedDuration || 180;
  const progress = Math.max(0, Math.min(100, ((latest?.missionTime ?? 0) / expected) * 100));

  return (
    <div className="flex min-h-screen flex-col bg-[#03060d] text-white">
      <div className="pointer-events-none fixed inset-0 gcs-scanlines opacity-[0.35]" />

      <header className="relative z-10 flex flex-wrap items-center gap-4 border-b border-white/10 bg-[#050b16]/95 px-5 py-2.5">
        <button
          onClick={onExit}
          className="flex items-center gap-1.5 rounded border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold tracking-widest text-slate-300 hover:bg-white/10"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> EXIT (ESC)
        </button>
        <div className="min-w-0">
          <div className="truncate text-[13px] font-bold tracking-[0.18em] text-white">{settings.missionName.toUpperCase()}</div>
          <div className="truncate text-[9px] tracking-[0.2em] text-slate-500">{settings.groundStationName} · {settings.teamName}</div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full animate-pulse" style={{ background: stateColor(phase), boxShadow: `0 0 16px ${stateColor(phase)}` }} />
            <span className="text-[26px] font-bold leading-none tracking-tight" style={{ color: stateColor(phase) }}>{phase.replace("_", " ")}</span>
          </div>
          <div className="h-9 w-px bg-white/10" />
          <div className="text-right">
            <div className="flex items-center justify-end gap-1 text-[8px] font-bold tracking-[0.2em] text-slate-500"><Timer className="h-3 w-3" /> MISSION TIME</div>
            <div className="mono-num text-[30px] font-bold leading-none text-white" style={{ textShadow: "0 0 18px rgba(56,189,248,0.35)" }}>
              {fmtMissionTime(latest?.missionTime ?? 0)}
            </div>
          </div>
          <div className="h-9 w-px bg-white/10" />
          <div className="text-right">
            <div className="text-[8px] font-bold tracking-[0.2em] text-slate-500">UTC</div>
            <div className="mono-num text-[15px] font-bold text-slate-200">{now.toLocaleTimeString("en-GB", { hour12: false })}</div>
          </div>
          <Pill tone={playback ? "record" : isSim ? "warn" : "ok"} dot>
            {playback ? "RECORDED" : isSim ? "SIMULATED" : "LIVE"}
          </Pill>
        </div>
      </header>

      <main className="relative z-10 flex-1 px-4 py-3">
        <div className="grid grid-cols-12 gap-3">
          <div className="col-span-12 xl:col-span-8">
            <CameraPanel
              url={settings.cameraUrl}
              status={eng.cameraStatus}
              onStatusChange={eng.setCameraStatus}
              missionTime={latest?.missionTime}
              timestamp={latest?.timestamp}
              packetPlaying={playback ? playback.playing : !stale}
              video={eng.cameraVideo}
              onVideoChange={eng.setCameraVideo}
              offset={eng.cameraOffset}
              onOffsetChange={eng.setCameraOffset}
              rate={playback?.rate ?? 1}
              source={playback ? "RECORDED" : isSim ? "SIM" : "LIVE"}
              height={300}
            />
          </div>

          <div className="col-span-12 xl:col-span-4 grid grid-cols-2 gap-3">
            <div className="col-span-2 rounded-lg border border-sky-400/15 bg-gradient-to-br from-[#0a1a2e] to-[#050b16] px-4 py-3">
              <div className="flex items-center gap-1.5 text-[9px] font-bold tracking-[0.22em] text-slate-500"><Gauge className="h-3 w-3" /> ALTITUDE</div>
              <div className="mt-1 flex items-end gap-2">
                <span className="mono-num text-[54px] font-bold leading-none text-white">{latest ? latest.altitude.toFixed(1) : "—"}</span>
                <span className="pb-2 text-[14px] font-semibold tracking-widest text-slate-500">m MSL</span>
              </div>
              <div className="mt-1"><Sparkline values={altHistory} color="#38bdf8" height={54} /></div>
            </div>
            {[
              { label: "VERTICAL SPEED", value: latest ? `${latest.verticalVelocity > 0 ? "+" : ""}${latest.verticalVelocity.toFixed(2)}` : "—", unit: "m/s", icon: Activity, tone: latest && latest.verticalVelocity > 0 ? "text-emerald-300" : "text-amber-300" },
              { label: "TEMPERATURE", value: fmtNum(latest?.temperature, 1), unit: "°C", icon: Thermometer, tone: "text-white" },
              { label: "PRESSURE", value: fmtNum(latest?.pressure, 1), unit: "kPa", icon: Gauge, tone: "text-white" },
              { label: "BATTERY", value: fmtNum(latest?.batteryVoltage, 2), unit: "V", icon: Battery, tone: (latest?.batteryVoltage ?? 9) < 7 ? "text-rose-300" : "text-emerald-300" },
              { label: "SIGNAL", value: latest ? latest.rssi.toFixed(0) : "—", unit: "dBm", icon: Signal, tone: "text-sky-300" },
              { label: "SAT FIX", value: `${latest?.gpsSatellites ?? 0}`, unit: "sats", icon: Satellite, tone: gpsOk ? "text-emerald-300" : "text-amber-300" },
            ].map((s) => (
              <div key={s.label} className="rounded-lg border border-white/10 bg-[#070f1d] px-3 py-2.5">
                <div className="flex items-center gap-1 text-[8px] font-bold tracking-[0.18em] text-slate-500"><s.icon className="h-3 w-3" /> {s.label}</div>
                <div className={`mono-num mt-0.5 text-[24px] font-bold leading-none ${s.tone}`}>
                  {s.value} <span className="text-[10px] font-semibold tracking-widest text-slate-500">{s.unit}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-12 gap-3">
          <div className="col-span-12 xl:col-span-7">
            <div className="rounded-lg border border-white/10 bg-[#070f1d] px-3 py-2">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-bold tracking-[0.2em] text-slate-500">FLIGHT PROGRESS</span>
                <span className="mono-num text-[10px] text-slate-400">{progress.toFixed(0)}% · APOGEE {Math.max(0, ...packets.map((p) => p.altitude)).toFixed(0)} m</span>
              </div>
              <div className="mt-1.5"><PhaseTimeline segments={phases} currentTime={latest?.missionTime} total={Math.max(expected, latest?.missionTime ?? 0, 1)} compact /></div>
              <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                <div><div className="text-[8px] tracking-[0.16em] text-slate-500">GNSS</div><div className={`mono-num text-[13px] font-bold ${gpsOk ? "text-emerald-300" : "text-amber-300"}`}>{gpsOk ? "LOCKED" : "NO FIX"}</div></div>
                <div><div className="text-[8px] tracking-[0.16em] text-slate-500">PACKETS</div><div className="mono-num text-[13px] font-bold text-white">{packets.length.toLocaleString()}</div></div>
                <div><div className="text-[8px] tracking-[0.16em] text-slate-500">RATE</div><div className="mono-num text-[13px] font-bold text-sky-300">{(playback ? playback.summary.sampleHz : eng.packetRate).toFixed(1)} Hz</div></div>
                <div><div className="text-[8px] tracking-[0.16em] text-slate-500">SENSORS</div><div className="mono-num text-[13px] font-bold text-white">{sensorHealth.filter((s) => s.state === "OK").length}/{sensorHealth.length}</div></div>
              </div>
            </div>
          </div>
          <div className="col-span-12 xl:col-span-5">
            <div className="rounded-lg border border-white/10 bg-[#070f1d] px-3 py-2">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-bold tracking-[0.2em] text-slate-500">LINK & ENVIRONMENT</span>
                <Pill tone={linkOk ? "ok" : "crit"} dot>{linkOk ? "TELEMETRY OK" : "LINK LOST"}</Pill>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[
                  { label: "WIND", value: windStats.available ? `${windStats.direction.toFixed(0)}° ${windStats.cardinal}` : "N/A", icon: Wind, ok: windStats.available },
                  { label: "PPM", value: ppmStats[0] ? `${ppmStats[0].current.toFixed(0)} ${ppmStats[0].unit}` : "N/A", icon: FlaskConical, ok: !!ppmStats[0] },
                  { label: "HUMIDITY", value: latest?.humidity !== undefined ? `${latest.humidity.toFixed(0)}%` : "N/A", icon: Radio, ok: latest?.humidity !== undefined },
                ].map((x) => (
                  <div key={x.label} className="rounded border border-white/[0.07] bg-white/[0.02] px-2 py-1.5">
                    <div className="flex items-center gap-1 text-[8px] tracking-[0.14em] text-slate-500"><x.icon className="h-2.5 w-2.5" /> {x.label}</div>
                    <div className={`mono-num mt-0.5 text-[13px] font-bold ${x.ok ? "text-white" : "text-slate-600"}`}>{x.value}</div>
                  </div>
                ))}
              </div>
              <div className="mt-2">
                <div className="flex items-center justify-between text-[8px] tracking-[0.16em] text-slate-500"><span>BATTERY</span><span className="mono-num">{fmtNum(latest?.batteryPercentage, 0)}%</span></div>
                <Meter value={latest?.batteryPercentage ?? 0} max={100} color="#34d399" height={4} />
              </div>
              <div className="mt-1 text-[9px] tracking-widest text-slate-600">{eng.isSim ? "SIMULATED TELEMETRY — NOT A REAL FLIGHT" : playback ? "RECORDED FLIGHT PLAYBACK" : "LIVE RADIO TELEMETRY"}</div>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-12 gap-3">
          <div className="col-span-12 xl:col-span-8">
            <TelemetryGraph config={ALTITUDE_GRAPH} data={packets} height={250} />
          </div>
          <div className="col-span-12 xl:col-span-4">
            <div className="overflow-hidden rounded-lg border border-white/10 bg-[#070f1d]">
              <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
                <span className="flex items-center gap-1.5 text-[9px] font-bold tracking-[0.2em] text-slate-500"><Camera className="h-3 w-3" /> GROUND TRACK</span>
                <StateBadge state={phase} />
              </div>
              <GroundTrack packets={packets} revision={eng.derivedKey} launch={{ latitude: eng.flightPlan.launch.latitude, longitude: eng.flightPlan.launch.longitude }} height={214} showAltitudeScale={false} />
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 flex items-center justify-between border-t border-white/[0.06] px-5 py-1.5 text-[9px] tracking-[0.2em] text-slate-600">
        <span>{settings.teamName} · {settings.groundStationName}</span>
        <span className="mono-num">T+ {(latest?.missionTime ?? 0).toFixed(1)}s · {latest?.state ?? "STANDBY"} · {packets.length.toLocaleString()} PKTS</span>
      </footer>
    </div>
  );
}
