/**
 * MISSION CONTROL — first screen.
 *
 * One glance must answer: what phase is it in, how high is it, what is the
 * environment, where is it, is the link healthy, what does the camera see and
 * how far through the flight are we? Everything shown is either measured,
 * clearly labelled as simulated, or explicitly marked as not fitted.
 */
import { useMemo } from "react";
import {
  Activity, AlertTriangle, ArrowDown, ArrowUp, Battery, CameraOff, Compass, Gauge,
  MapPinned, Radio, Satellite, Signal, Thermometer, Timer, Wind, FlaskConical,
  Droplets, Waves, CheckCircle2, Info, Wifi, WifiOff,
} from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import CameraPanel from "@/gcs/CameraPanel";
import GroundTrack from "@/gcs/GroundTrack";
import {
  Meter, Panel, PhaseTimeline, Pill, Readout, SensorRow, Sparkline, Stat, TelemetryGraph,
  dataSourceBadge, fmtMissionTime, fmtNum, fmtUtc, stateColor,
} from "@/gcs/components";
import { ALTITUDE_GRAPH, BATTERY_VOLTAGE_GRAPH, TEMPERATURE_GRAPH } from "@/gcs/graphConfigs";
import type { MissionState } from "@/types/telemetry";

function MiniHorizon({ roll, pitch }: { roll: number; pitch: number }) {
  const clamp = (v: number) => Math.max(-25, Math.min(25, v));
  return (
    <svg viewBox="0 0 100 56" className="w-full" aria-hidden>
      <defs>
        <clipPath id="mh-clip">
          <rect x="4" y="4" width="92" height="48" rx="4" />
        </clipPath>
      </defs>
      <g clipPath="url(#mh-clip)">
        <g transform={`translate(50 28) rotate(${-roll}) translate(0 ${clamp(pitch) * 0.9})`}>
          <rect x="-60" y="-60" width="120" height="60" fill="#0d2038" />
          <rect x="-60" y="0" width="120" height="60" fill="#132417" />
          <line x1="-60" y1="0" x2="60" y2="0" stroke="#e2e8f0" strokeWidth="0.8" />
          {[-15, -10, -5, 5, 10, 15].map((d) => (
            <line key={d} x1="-10" y1={-d} x2="10" y2={-d} stroke="rgba(226,232,240,0.35)" strokeWidth="0.4" />
          ))}
        </g>
      </g>
      <rect x="4" y="4" width="92" height="48" rx="4" fill="none" stroke="rgba(56,189,248,0.25)" />
      <path d="M42 28h5M53 28h5M50 26v4" stroke="#38bdf8" strokeWidth="0.9" />
      <text x="6" y="11" fontSize="4" fill="#64748b" fontWeight="700">ROLL {roll.toFixed(0)}°</text>
      <text x="94" y="11" fontSize="4" fill="#64748b" fontWeight="700" textAnchor="end">PITCH {pitch.toFixed(0)}°</text>
    </svg>
  );
}

function CommsBars({ rssi }: { rssi: number }) {
  // -100 dBm (1 bar) … -40 dBm (5 bars)
  const bars = Math.max(1, Math.min(5, Math.round(((rssi + 100) / 60) * 5)));
  return (
    <div className="flex items-end gap-[2px] h-4">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="w-[3px] rounded-sm"
          style={{
            height: `${4 + i * 3}px`,
            background: i < bars ? (bars <= 2 ? "#fbbf24" : "#34d399") : "rgba(148,163,184,0.18)",
          }}
        />
      ))}
    </div>
  );
}

export default function OverviewTab() {
  const eng = useTelemetry();
  const { latest, packets, stale, settings, phases, sensorHealth, ppmStats, windStats, isSim, playback } = eng;
  const ds = dataSourceBadge(latest?.dataSource ?? (playback ? "RECORDED" : isSim ? "SIMULATED" : undefined));
  const phase = (latest?.state ?? "STANDBY") as MissionState;
  const phaseColor = stateColor(phase);

  const altHistory = useMemo(() => packets.slice(-90).map((p) => p.altitude), [packets]);
  const velHistory = useMemo(() => packets.slice(-90).map((p) => p.verticalVelocity), [packets]);
  const battHistory = useMemo(() => packets.slice(-90).map((p) => p.batteryVoltage), [packets]);
  const tempHistory = useMemo(() => packets.slice(-90).map((p) => p.temperature), [packets]);

  const apogee = useMemo(() => Math.max(0, ...packets.map((p) => p.altitude)), [packets]);
  const missionElapsed = latest?.missionTime ?? 0;
  const expectedDuration = eng.flightPlan.mission.expectedDuration || 180;
  const progress = Math.max(0, Math.min(100, (missionElapsed / expectedDuration) * 100));
  const altitudeAgl = latest ? latest.altitude - (eng.flightPlan.launch.altitude ?? 0) : 0;
  const accelMag = latest ? Math.hypot(latest.accelerationX, latest.accelerationY, latest.accelerationZ) : 0;

  const linkOk = playback ? true : isSim ? !stale : eng.wsStatus === "connected" && !stale;
  const gpsOk = (latest?.gpsSatellites ?? 0) >= 4;
  const recentEvents = eng.alerts.slice(0, 6);

  const envItems: Array<{ label: string; value: string; unit: string; icon: typeof Thermometer; sub?: string; tone?: "default" | "warn" | "crit" | "ok" | "info" }> = [];
  if (latest) {
    envItems.push({ label: "Temperature", value: fmtNum(latest.temperature, 1), unit: "°C", icon: Thermometer, sub: "Onboard sensor" });
    envItems.push({ label: "Pressure", value: fmtNum(latest.pressure, 2), unit: "kPa", icon: Gauge, sub: "Barometer" });
    if (latest.humidity !== undefined) envItems.push({ label: "Humidity", value: fmtNum(latest.humidity, 1), unit: "%RH", icon: Droplets, sub: "Relative humidity" });
    if (latest.ppm !== undefined) envItems.push({ label: settings.ppmConfig.name, value: fmtNum(ppmStats[0]?.current ?? latest.ppm, 0), unit: settings.ppmConfig.unit, icon: FlaskConical, sub: settings.ppmConfig.gas || "Gas sensor" });
    if (latest.windDirection !== undefined) envItems.push({ label: "Wind", value: `${fmtNum(latest.windDirection, 0)}°`, unit: windStats.cardinal, icon: Wind, sub: "Direction from N" });
    if (latest.windSpeed !== undefined) envItems.push({ label: "Wind Speed", value: fmtNum(latest.windSpeed, 1), unit: "m/s", icon: Waves, sub: windStats.avgSpeed !== null ? `avg ${windStats.avgSpeed.toFixed(1)}` : undefined });
  }
  const optionalEnvFitted = latest?.humidity !== undefined || latest?.ppm !== undefined || latest?.windDirection !== undefined || latest?.windSpeed !== undefined;

  return (
    <div className="space-y-2.5">
      {/* ── Status band ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 xl:col-span-5" dense>
          <div className="px-3.5 pt-3 pb-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-500">
                  <Radio className="w-3 h-3" /> Flight phase
                </div>
                <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                  <span className="h-2.5 w-2.5 rounded-full animate-pulse" style={{ background: phaseColor, boxShadow: `0 0 12px ${phaseColor}` }} />
                  <span className="text-[27px] font-bold leading-none tracking-tight" style={{ color: phaseColor }}>
                    {phase.replace("_", " ")}
                  </span>
                  <Pill tone={playback ? "record" : isSim ? "warn" : "ok"} dot>
                    {playback ? "RECORDED" : isSim ? "SIMULATED" : "LIVE"}
                  </Pill>
                </div>
                <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-500">
                  <span className="truncate max-w-[190px]">{settings.missionName}</span>
                  <span className="text-slate-700">·</span>
                  <span className="truncate max-w-[130px]">{settings.groundStationName}</span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="flex items-center justify-end gap-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-slate-500">
                  <Timer className="w-3 h-3" /> Mission time
                </div>
                <div className="mono-num mt-1 text-[28px] font-bold leading-none tracking-tight text-white gcs-text-glow">
                  {fmtMissionTime(missionElapsed)}
                </div>
                <div className="mono-num mt-1 text-[9px] tracking-widest text-slate-500">{fmtUtc(latest?.timestamp)} UTC</div>
              </div>
            </div>

            <div className="mt-3">
              <PhaseTimeline segments={phases} currentTime={missionElapsed} total={Math.max(expectedDuration, missionElapsed, 1)} compact />
            </div>

            <div className="mt-2.5 flex items-center gap-3">
              <div className="flex-1">
                <div className="flex items-center justify-between text-[8px] font-bold uppercase tracking-[0.16em] text-slate-500">
                  <span>Flight progress</span>
                  <span className="mono-num text-slate-400">{progress.toFixed(0)}%</span>
                </div>
                <div className="mt-1"><Meter value={progress} max={100} color="#38bdf8" height={3} /></div>
              </div>
              <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 mono-num text-[9px] tracking-wider text-slate-400">
                APOGEE {apogee.toFixed(0)} m
              </span>
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 sm:col-span-7 xl:col-span-4" dense>
          <div className="px-3.5 pt-2.5 pb-2 flex flex-col h-full">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-500">
                <Gauge className="w-3 h-3" /> Altitude
              </div>
              <span className={`text-[9px] font-bold tracking-widest ${stale ? "text-amber-300" : "text-slate-500"}`}>{stale ? "STALE" : "BAROMETRIC"}</span>
            </div>
            <div className="mt-1 flex items-end gap-2">
              <span className="mono-num text-[40px] leading-none font-bold tracking-tight text-white gcs-text-glow">
                {latest ? latest.altitude.toFixed(1) : "—"}
              </span>
              <span className="pb-1 text-[12px] font-semibold uppercase tracking-widest text-slate-500">m MSL</span>
              <span className="ml-auto pb-1 flex items-center gap-1 mono-num text-[11px] text-slate-400">
                {altitudeAgl >= 0 ? <ArrowUp className="w-3 h-3 text-emerald-400" /> : <ArrowDown className="w-3 h-3 text-amber-400" />}
                {Math.abs(altitudeAgl).toFixed(1)} m AGL
              </span>
            </div>
            <div className="mt-1 -mb-1">
              <Sparkline values={altHistory} color="#38bdf8" height={44} />
            </div>
            <div className="mt-auto grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-1.5">
              <Stat label="GNSS ALT" value={latest ? fmtNum(latest.gpsAltitude, 1) : "—"} unit="m" size="sm" tone="muted" />
              <Stat label="APOGEE" value={apogee.toFixed(0)} unit="m" size="sm" tone="info" />
              <Stat label="SAT FIX" value={gpsOk ? "LOCKED" : "NO FIX"} size="sm" tone={gpsOk ? "ok" : "warn"} mono={false} />
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 sm:col-span-5 xl:col-span-3" title="Link & Comms" icon={Signal} dense
          right={<Pill tone={linkOk ? "ok" : stale ? "crit" : "warn"} dot>{linkOk ? "ONLINE" : stale ? "LOST" : "IDLE"}</Pill>}>
          <div className="px-3 py-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
            <Stat label="Packets" value={playback ? packets.length.toLocaleString() : eng.packetStats.received.toLocaleString()} size="sm" sub={playback ? "in replay" : `${eng.packetStats.valid.toLocaleString()} valid`} />
            <Stat label="Rate" value={(playback ? playback.summary.sampleHz : eng.packetRate).toFixed(1)} unit="Hz" size="sm" tone="info" />
            <Stat label="Loss" value={playback ? "—" : `${eng.packetStats.lossPct.toFixed(1)}%`} size="sm" tone={eng.packetStats.lossPct > 5 ? "crit" : "default"} sub={playback ? "recording" : `${eng.packetStats.gapLost} gaps`} />
            <Stat label="Last pkt" value={playback ? "REC" : stale ? `${eng.timeSinceLastPacket.toFixed(0)}s` : `${(eng.packetStats.lastIntervalMs / 1000).toFixed(2)}s`} size="sm" tone={stale ? "warn" : "default"} sub={playback ? "playback" : "interval"} />
            <div className="col-span-2 flex items-center justify-between rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
              <div>
                <div className="text-[8px] font-semibold uppercase tracking-[0.16em] text-slate-500">RSSI</div>
                <div className="mono-num text-[13px] font-bold text-white">{latest?.rssi !== undefined ? `${latest.rssi.toFixed(0)} dBm` : "—"}</div>
              </div>
              <CommsBars rssi={latest?.rssi ?? -100} />
            </div>
          </div>
        </Panel>
      </div>

      {/* ── Camera + flight core + environment ───────────────────────── */}
      <div className="grid grid-cols-12 gap-2.5">
        <CameraPanel
          className="col-span-12 lg:col-span-6 xl:col-span-5"
          url={settings.cameraUrl}
          status={eng.cameraStatus}
          onStatusChange={eng.setCameraStatus}
          missionTime={missionElapsed}
          timestamp={latest?.timestamp}
          packetPlaying={playback ? playback.playing : eng.isLive && !stale}
          video={eng.cameraVideo}
          onVideoChange={eng.setCameraVideo}
          offset={eng.cameraOffset}
          onOffsetChange={eng.setCameraOffset}
          rate={playback?.rate ?? 1}
          source={playback ? "RECORDED" : isSim ? "SIM" : "LIVE"}
          height={250}
        />

        <div className="col-span-12 sm:col-span-6 lg:col-span-3 xl:col-span-3 grid grid-cols-2 gap-2.5 content-start">
          <Panel className="col-span-2" title="Flight Vector" icon={Activity} dense>
            <div className="px-3 py-2 grid grid-cols-2 gap-3">
              <Stat
                label="Vertical speed"
                value={latest ? `${latest.verticalVelocity > 0 ? "+" : ""}${latest.verticalVelocity.toFixed(2)}` : "—"}
                unit="m/s"
                size="lg"
                tone={!latest ? "muted" : latest.verticalVelocity > 0.2 ? "ok" : latest.verticalVelocity < -0.2 ? "warn" : "default"}
                sub={latest ? (latest.verticalVelocity > 0.2 ? "CLIMBING" : latest.verticalVelocity < -0.2 ? "DESCENDING" : "LEVEL") : "no data"}
              />
              <Stat
                label="Acceleration"
                value={latest ? accelMag.toFixed(2) : "—"}
                unit="m/s²"
                size="lg"
                tone={accelMag > 25 ? "warn" : "default"}
                sub={latest ? `Z ${fmtNum(latest.accelerationZ, 2)}` : "no data"}
              />
              <div className="col-span-2 -mb-1"><Sparkline values={velHistory} color="#34d399" height={30} /></div>
            </div>
          </Panel>

          <Panel className="col-span-2" title="Attitude" icon={Compass} dense
            right={<Pill tone={latest && latest.gyroX !== 0 ? "ok" : "neutral"}>{latest && latest.gyroX !== 0 ? "IMU" : "NO IMU"}</Pill>}>
            <div className="px-2 py-1.5">
              <MiniHorizon roll={latest?.roll ?? 0} pitch={latest?.pitch ?? 0} />
              <div className="mt-1 grid grid-cols-3 gap-1 text-center">
                {[
                  ["ROLL", latest?.roll, "°"],
                  ["PITCH", latest?.pitch, "°"],
                  ["YAW", latest?.yaw, "°"],
                ].map(([k, v, u]) => (
                  <div key={k as string}>
                    <div className="text-[8px] font-semibold tracking-widest text-slate-500">{k as string}</div>
                    <div className="mono-num text-[11px] font-bold text-slate-200">
                      {typeof v === "number" ? `${v.toFixed(1)}${u as string}` : "—"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        </div>

        <div className="col-span-12 sm:col-span-6 lg:col-span-3 xl:col-span-4 grid grid-cols-2 gap-2.5 content-start">
          <Panel className="col-span-2" title="Environment" icon={Thermometer} dense
            right={<span className="text-[8px] tracking-widest text-slate-500">{envItems.length} CHANNELS</span>}>
            <div className="px-3 py-2">
              <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                {envItems.map((item) => (
                  <div key={item.label} className="min-w-0">
                    <div className="flex items-center gap-1 text-[8px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                      <item.icon className="w-2.5 h-2.5" />
                      <span className="truncate">{item.label}</span>
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1">
                      <span className="mono-num text-[17px] font-bold leading-none text-white">{item.value}</span>
                      <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">{item.unit}</span>
                    </div>
                    {item.sub && <div className="mt-0.5 text-[8px] tracking-wide text-slate-600 truncate">{item.sub}</div>}
                  </div>
                ))}
              </div>
              {!latest && (
                <div className="py-4 text-center text-[9px] tracking-widest text-slate-600">AWAITING TELEMETRY</div>
              )}
              {!optionalEnvFitted && latest && (
                <div className="mt-2 flex items-start gap-1.5 rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
                  <Info className="mt-[1px] w-3 h-3 shrink-0 text-slate-500" />
                  <span className="text-[9px] leading-3 tracking-wide text-slate-500">
                    Humidity, gas and wind channels are not reported by this payload — they are hidden rather than faked.
                  </span>
                </div>
              )}
            </div>
          </Panel>

          <Panel className="col-span-2" title="Power" icon={Battery} dense
            right={<Pill tone={(latest?.batteryVoltage ?? 9) < 7 ? "crit" : (latest?.batteryVoltage ?? 9) < 7.4 ? "warn" : "ok"}>
              {(latest?.batteryVoltage ?? 9) < 7 ? "LOW" : (latest?.batteryVoltage ?? 9) < 7.4 ? "WATCH" : "NOMINAL"}
            </Pill>}>
            <div className="px-3 py-2">
              <div className="flex items-end justify-between gap-2">
                <div className="flex items-baseline gap-1">
                  <span className="mono-num text-[26px] leading-none font-bold text-white">{fmtNum(latest?.batteryVoltage, 2)}</span>
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">V</span>
                </div>
                <div className="text-right">
                  <div className="text-[8px] font-semibold uppercase tracking-[0.14em] text-slate-500">Charge</div>
                  <div className="mono-num text-[12px] font-bold text-slate-200">{fmtNum(latest?.batteryPercentage, 0)}%</div>
                </div>
              </div>
              <div className="mt-2">
                <Meter value={latest?.batteryPercentage ?? 0} max={100} color="#34d399" warnAt={25} critAt={10} height={4} />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <Stat label="Current" value={fmtNum(latest?.batteryCurrent, 2)} unit="A" size="sm" />
                <Stat label="Cells" value={latest ? (latest.batteryVoltage / 2).toFixed(2) : "—"} unit="V/c" size="sm" tone="muted" />
                <div className="-mt-0.5"><Sparkline values={battHistory} color="#34d399" height={22} fill={false} /></div>
              </div>
            </div>
          </Panel>

          <Panel className="col-span-2" title="Packet Integrity" icon={Activity} dense
            right={<Pill tone={eng.packetStats.invalid > 0 ? "warn" : "neutral"}>{eng.packetStats.received.toLocaleString()} RX</Pill>}>
            <div className="px-3 py-1.5">
              <Readout
                rows={[
                  { k: "Invalid frames", v: eng.packetStats.invalid.toLocaleString(), tone: eng.packetStats.invalid > 0 ? "text-amber-300" : "text-slate-300" },
                  { k: "Duplicates", v: eng.packetStats.duplicates.toLocaleString() },
                  { k: "Missing ids", v: eng.packetStats.gapLost.toLocaleString() },
                  { k: "Interval / jitter", v: `${eng.packetStats.lastIntervalMs.toFixed(0)} / ${eng.packetStats.jitterMs.toFixed(0)} ms` },
                  { k: "Buffer", v: `${Math.round((eng.packets.length / eng.bufferCapacity) * 100)}% · ${eng.packets.length.toLocaleString()}` },
                ]}
              />
            </div>
          </Panel>
        </div>
      </div>

      {/* ── Ground track · sensor health · events ────────────────────── */}
      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-5" title="Ground Track" icon={MapPinned} dense
          right={<Pill tone={gpsOk ? "ok" : "warn"} dot>{gpsOk ? "GNSS LOCKED" : "NO FIX"}</Pill>}>
          <GroundTrack
            packets={packets}
            revision={eng.derivedKey}
            prediction={eng.prediction.predicted}
            launch={{ latitude: eng.flightPlan.launch.latitude, longitude: eng.flightPlan.launch.longitude }}
            height={196}
          />
        </Panel>

        <Panel className="col-span-12 sm:col-span-6 lg:col-span-4" title="Sensor Health" icon={CheckCircle2} dense
          right={<span className="text-[8px] tracking-widest text-slate-500">{sensorHealth.filter((s) => s.state === "OK").length}/{sensorHealth.length} OK</span>}>
          <div className="p-2">
            <div className="max-h-[150px] overflow-auto custom-scrollbar pr-0.5">
              <SensorRow sensors={sensorHealth} />
            </div>
            <div className="mt-2 rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
              <Readout
                rows={[
                  { k: "Source", v: ds.long, tone: "text-slate-300" },
                  { k: "Serial radio", v: eng.serialStatus === "connected" ? "CONNECTED" : eng.serialStatus.toUpperCase(), tone: eng.serialStatus === "connected" ? "text-emerald-300" : "text-slate-400" },
                  { k: "WebSocket", v: eng.wsStatus.toUpperCase(), tone: eng.wsStatus === "connected" ? "text-emerald-300" : "text-slate-400" },
                ]}
              />
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 sm:col-span-6 lg:col-span-3" title="Event Log" icon={AlertTriangle} dense
          right={<span className="mono-num text-[10px] text-slate-500">{eng.alerts.length}</span>}>
          <div className="divide-y divide-white/[0.04] max-h-[252px] overflow-auto custom-scrollbar">
            {recentEvents.length === 0 ? (
              <div className="px-3 py-8 text-center">
                <CheckCircle2 className="mx-auto w-4 h-4 text-slate-600" />
                <div className="mt-1 text-[9px] tracking-widest text-slate-600">NO EVENTS</div>
              </div>
            ) : (
              recentEvents.map((a) => (
                <div key={a.id} className="flex items-start gap-2 px-2.5 py-1.5">
                  <span
                    className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                      a.level === "CRITICAL" || a.level === "ERROR" ? "bg-rose-400" : a.level === "WARNING" ? "bg-amber-400" : "bg-sky-400"
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="mono-num text-[8px] tracking-wider text-slate-500">{fmtMissionTime(a.missionTime)}</span>
                      {a.category && <span className="text-[7px] font-bold tracking-widest text-slate-600">{a.category}</span>}
                    </div>
                    <div className="text-[10px] leading-4 text-slate-300 line-clamp-2">{a.message}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>

      {/* ── Inline trends ────────────────────────────────────────────── */}
      <div className="grid grid-cols-12 gap-2.5">
        <div className="col-span-12">
          <TelemetryGraph config={ALTITUDE_GRAPH} data={packets} height={158} />
        </div>
      </div>
      <div className="grid grid-cols-12 gap-2.5">
        <div className="col-span-12 md:col-span-6 xl:col-span-4"><TelemetryGraph config={TEMPERATURE_GRAPH} data={packets} height={150} /></div>
        <div className="col-span-12 md:col-span-6 xl:col-span-4"><TelemetryGraph config={BATTERY_VOLTAGE_GRAPH} data={packets} height={150} /></div>
        <div className="col-span-12 xl:col-span-4">
          <Panel title="Payload Channels" icon={FlaskConical} dense className="h-[150px]"
            right={<Pill tone={optionalEnvFitted ? "info" : "neutral"}>{optionalEnvFitted ? "FITTED" : "BASE SENSORS"}</Pill>}>
            <div className="px-3 py-2">
              <Readout
                rows={[
                  { k: "Gas / PPM", v: latest?.ppm !== undefined ? `${ppmStats[0]?.current.toFixed(0) ?? latest.ppm} ${settings.ppmConfig.unit}` : "NOT FITTED", tone: latest?.ppm !== undefined ? "text-orange-300" : "text-slate-500" },
                  { k: "Wind direction", v: windStats.available ? `${windStats.direction.toFixed(0)}° ${windStats.cardinal}` : "NOT FITTED", tone: windStats.available ? "text-cyan-300" : "text-slate-500" },
                  { k: "Wind speed", v: windStats.speedAvailable ? `${windStats.speed?.toFixed(1)} m/s` : "NOT FITTED", tone: windStats.speedAvailable ? "text-violet-300" : "text-slate-500" },
                  { k: "Humidity", v: latest?.humidity !== undefined ? `${latest.humidity.toFixed(1)} %RH` : "NOT FITTED", tone: latest?.humidity !== undefined ? "text-cyan-300" : "text-slate-500" },
                ]}
              />
            </div>
          </Panel>
        </div>
      </div>

      {/* Footer provenance strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-white/[0.05] bg-white/[0.015] px-3 py-1.5">
        <span className="flex items-center gap-1.5 text-[9px] tracking-widest text-slate-500">
          {linkOk ? <Wifi className="w-3 h-3 text-emerald-400" /> : <WifiOff className="w-3 h-3 text-amber-400" />}
          {playback ? "RECORDED FLIGHT PLAYBACK" : isSim ? "PHYSICS SIMULATION — NOT MEASURED" : "LIVE RADIO TELEMETRY"}
        </span>
        <span className="text-[9px] tracking-widest text-slate-600">·</span>
        <span className="text-[9px] tracking-widest text-slate-600">{packets.length.toLocaleString()} PACKETS BUFFERED</span>
        <span className="text-[9px] tracking-widest text-slate-600">·</span>
        <span className="flex items-center gap-1.5 text-[9px] tracking-widest text-slate-600">
          <CameraOff className="w-3 h-3" /> CAMERA {eng.cameraStatus}
        </span>
        <span className="ml-auto flex items-center gap-1.5 text-[9px] tracking-widest text-slate-600">
          <Satellite className="w-3 h-3" /> {latest?.gpsSatellites ?? 0} SATS · HDOP N/A
        </span>
      </div>
    </div>
  );
}
