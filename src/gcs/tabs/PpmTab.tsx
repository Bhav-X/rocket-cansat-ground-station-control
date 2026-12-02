/**
 * PPM / gas sensor section.
 *
 * The measured gas is never assumed: sensor name, gas label, unit, full-scale
 * and calibration (value = raw × slope + offset) are operator-configurable.
 * Multiple channels from the same payload are listed and charted independently.
 */
import { useMemo, useState } from "react";
import { FlaskConical, Gauge, SlidersHorizontal, Clock3, Radio, AlertCircle, Droplets } from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import { Meter, Panel, Pill, Readout, Stat, TelemetryGraph, fmtNum, fmtUtc, fmtMissionTime, filterWindow, type GraphConfig } from "@/gcs/components";
import type { TelemetryPacket } from "@/types/telemetry";
import AirQualityProfile from "@/gcs/AirQualityProfile";

export default function PpmTab() {
  const eng = useTelemetry();
  const { packets, latest, settings, setSettings, stale } = eng;
  const cfg = settings.ppmConfig;
  const [windowSec, setWindowSec] = useState(300);
  const [selectedChannel, setSelectedChannel] = useState<string>("__primary");
  const [configOpen, setConfigOpen] = useState(false);
  const [view, setView] = useState<"live" | "profile" | "3d">("live");

  const channels = eng.ppmStats;
  const primaryId = channels[0]?.id ?? cfg.sensorId;
  const active = channels.find((c) => c.id === selectedChannel) ?? channels[0];

  // Global calibration belongs to the flat `ppm` field; each named channel is
  // calibrated on its own and defaults to identity, so a gas slope cannot
  // rescale a particulate reading in µg/m³.
  const cal = (v: number) => v * (Number.isFinite(cfg.slope) ? cfg.slope : 1) + (Number.isFinite(cfg.offset) ? cfg.offset : 0);
  const calChannel = (id: string, v: number) => {
    const entry = cfg.channelCal?.[id];
    if (!entry) return v;
    const slope = Number.isFinite(entry.slope) ? entry.slope : 1;
    const offset = Number.isFinite(entry.offset) ? entry.offset : 0;
    return v * slope + offset;
  };

  const chartPackets = useMemo(() => {
    const id = selectedChannel === "__primary" ? primaryId : selectedChannel;
    return filterWindow(packets, windowSec).map((p) => {
      const channelRaw = p.ppmChannels?.find((c) => c.id === id)?.value;
      const flatRaw = (p.ppmChannels?.length ?? 0) === 0 ? p.ppm : undefined;
      const value =
        channelRaw !== undefined ? calChannel(id, channelRaw) : flatRaw !== undefined ? cal(flatRaw) : null;
      return {
        missionTime: p.missionTime,
        timestamp: p.timestamp,
        packetId: p.packetId,
        state: p.state,
        ppm: value,
      } as unknown as TelemetryPacket;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packets, windowSec, selectedChannel, primaryId, cfg.sensorId, cfg.slope, cfg.offset, cfg.channelCal, eng.derivedKey]);

  const graph: GraphConfig = {
    title: `${active?.name ?? cfg.name} — concentration`,
    unit: active?.unit ?? cfg.unit,
    keys: [{ k: "ppm", color: "#fb923c", name: (cfg.gas || "PPM").toUpperCase() }],
    yMin: 0,
  };

  const windowed = filterWindow(packets, windowSec);
  const noSensor = channels.length === 0;

  const applyCalibration = (slope: number, offset: number) => {
    setSettings({ ...settings, ppmConfig: { ...cfg, slope, offset } });
  };

  const channelCal = (id: string) => cfg.channelCal?.[id] ?? { slope: 1, offset: 0 };
  const setChannelCal = (id: string, patch: Partial<{ slope: number; offset: number }>) => {
    const current = cfg.channelCal?.[id] ?? { slope: 1, offset: 0 };
    setSettings({
      ...settings,
      ppmConfig: { ...cfg, channelCal: { ...(cfg.channelCal ?? {}), [id]: { ...current, ...patch } } },
    });
  };
  const activeCal = active ? channelCal(active.id) : { slope: cfg.slope, offset: cfg.offset };

  const viewToggle = (
    <div className="flex items-center gap-1 rounded border border-white/10 bg-[#0b1428] p-0.5">
      {(["live", "profile", "3d"] as const).map((v) => (
        <button
          key={v}
          onClick={() => setView(v)}
          className={`px-2.5 py-1 rounded text-[10px] font-bold tracking-widest uppercase ${view === v ? "bg-orange-400 text-[#1a0d02]" : "text-slate-400 hover:text-white"}`}
        >
          {v === "live" ? "LIVE" : v === "profile" ? "ALT PROFILE" : "3D CLOUD"}
        </button>
      ))}
    </div>
  );

  if (view !== "live") {
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="info" dot>{active?.name ?? cfg.name}</Pill>
          <span className="text-[10px] tracking-widest text-slate-500">CONCENTRATION BY ALTITUDE</span>
          <div className="ml-auto">{viewToggle}</div>
        </div>
        <AirQualityProfile
          packets={packets}
          channelId={active?.id ?? primaryId}
          channelName={active?.name ?? cfg.name}
          unit={active?.unit ?? cfg.unit}
          revision={eng.derivedKey}
          mode={view}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={noSensor ? "neutral" : stale ? "warn" : "ok"} dot>
          {noSensor ? "NO PPM SENSOR DETECTED" : stale ? "SENSOR STALE" : "SENSOR ONLINE"}
        </Pill>
        <span className="text-[10px] tracking-widest text-slate-500">
          {active ? `${active.name} · ${active.unit} · ${active.samples.toLocaleString()} SAMPLES` : "Awaiting a ppm channel in telemetry"}
        </span>
        <div className="ml-auto">{viewToggle}</div>
        <div className="flex items-center gap-1 rounded border border-white/10 bg-[#0b1428] p-0.5">
          {([60, 300, 600, -1] as const).map((w) => (
            <button
              key={w}
              onClick={() => setWindowSec(w)}
              className={`px-2 py-0.5 rounded text-[10px] mono-num font-semibold ${windowSec === w ? "bg-white text-[#0a1430]" : "text-slate-400 hover:text-white"}`}
            >
              {w === -1 ? "ALL" : w >= 60 ? `${w / 60}M` : `${w}S`}
            </button>
          ))}
        </div>
        <button
          onClick={() => setConfigOpen((v) => !v)}
          className={`h-7 px-2.5 rounded border text-[10px] font-bold tracking-widest flex items-center gap-1.5 ${configOpen ? "bg-sky-500 text-[#04121a] border-sky-400" : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"}`}
        >
          <SlidersHorizontal className="w-3 h-3" /> SENSOR CONFIG
        </button>
      </div>

      {configOpen && (
        <Panel title="PPM Sensor Configuration" icon={SlidersHorizontal} dense
          right={<span className="text-[8px] tracking-widest text-slate-500">DISPLAYED = RAW × SLOPE + OFFSET</span>}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 p-3">
            {[
              { key: "name", label: "SENSOR NAME", placeholder: "MQ-135" },
              { key: "gas", label: "MEASURAND (FREE TEXT)", placeholder: "e.g. CO₂ / VOC / dust" },
              { key: "unit", label: "UNIT", placeholder: "ppm" },
            ].map((f) => (
              <label key={f.key} className="block">
                <span className="text-[9px] tracking-[0.14em] font-semibold text-slate-500">{f.label}</span>
                <input
                  value={(cfg as any)[f.key]}
                  placeholder={f.placeholder}
                  onChange={(e) => setSettings({ ...settings, ppmConfig: { ...cfg, [f.key]: e.target.value } })}
                  className="mt-1 w-full rounded border border-white/10 bg-[#040a16] px-2 py-1.5 mono-num text-[11px] text-white focus:border-sky-400/50 focus:outline-none"
                />
              </label>
            ))}
            {[
              { key: "maxValue", label: "FULL SCALE", step: 10 },
              { key: "slope", label: "SLOPE", step: 0.01 },
              { key: "offset", label: "OFFSET", step: 0.1 },
            ].map((f) => (
              <label key={f.key} className="block">
                <span className="text-[9px] tracking-[0.14em] font-semibold text-slate-500">{f.label}</span>
                <input
                  type="number"
                  step={f.step}
                  value={(cfg as any)[f.key]}
                  onChange={(e) => setSettings({ ...settings, ppmConfig: { ...cfg, [f.key]: Number(e.target.value) } })}
                  className="mt-1 w-full rounded border border-white/10 bg-[#040a16] px-2 py-1.5 mono-num text-[11px] text-white focus:border-sky-400/50 focus:outline-none"
                />
              </label>
            ))}
            <div className="sm:col-span-2 lg:col-span-6 rounded border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
              <p className="text-[10px] leading-4 text-slate-400">
                <span className="font-bold tracking-widest text-slate-300">FLAT ppm FIELD.</span> These two values apply only to a packet's plain
                {" "}<span className="mono-num text-slate-300">ppm</span> number. Named channels are calibrated per channel below and default to
                {" "}<span className="mono-num text-slate-300">×1 +0</span>, so a gas slope never rescales a particulate reading in µg/m³.
                {cfg.slope !== 1 || cfg.offset !== 0 ? (
                  <button onClick={() => applyCalibration(1, 0)} className="ml-2 text-[10px] font-bold tracking-widest text-sky-300 hover:text-sky-200">
                    RESET FLAT CALIBRATION
                  </button>
                ) : null}
              </p>
            </div>
            {channels.length > 0 && (
              <div className="sm:col-span-2 lg:col-span-6 rounded border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
                <div className="text-[9px] font-bold tracking-[0.14em] text-slate-400">PER-CHANNEL CALIBRATION · DISPLAYED = RAW × SLOPE + OFFSET</div>
                <div className="mt-1.5 space-y-1">
                  {channels.map((c) => {
                    const cc = channelCal(c.id);
                    return (
                      <div key={c.id} className="flex items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate text-[10px] text-slate-300">
                          {c.name} <span className="text-slate-600">{c.id} · {c.unit}</span>
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          value={cc.slope}
                          title="slope"
                          onChange={(e) => setChannelCal(c.id, { slope: Number(e.target.value) })}
                          className="w-16 rounded border border-white/10 bg-[#040a16] px-1.5 py-0.5 mono-num text-[10px] text-white focus:border-sky-400/50 focus:outline-none"
                        />
                        <input
                          type="number"
                          step="0.1"
                          value={cc.offset}
                          title="offset"
                          onChange={(e) => setChannelCal(c.id, { offset: Number(e.target.value) })}
                          className="w-16 rounded border border-white/10 bg-[#040a16] px-1.5 py-0.5 mono-num text-[10px] text-white focus:border-sky-400/50 focus:outline-none"
                        />
                        <button
                          onClick={() => setChannelCal(c.id, { slope: 1, offset: 0 })}
                          className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] font-bold text-slate-400 hover:text-white"
                        >
                          ×1
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </Panel>
      )}

      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-4" title="Current Reading" icon={FlaskConical} dense
          right={<Pill tone={latest?.ppm !== undefined || (latest?.ppmChannels?.length ?? 0) > 0 ? "ok" : "neutral"} dot>
            {latest?.ppm !== undefined || (latest?.ppmChannels?.length ?? 0) > 0 ? "REPORTING" : "NO DATA"}
          </Pill>}>
          <div className="p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[9px] tracking-[0.16em] font-semibold uppercase text-slate-500">{active?.name ?? cfg.name}</div>
                <div className="mt-1 flex items-end gap-1.5">
                  {active ? (
                    <>
                      <span className="mono-num text-[46px] leading-none font-bold tracking-tight text-white gcs-text-glow">
                        {active.current.toFixed(active.unit === "ppm" ? 0 : 1)}
                      </span>
                      <span className="pb-1.5 text-[12px] font-semibold uppercase tracking-widest text-slate-500">{active.unit}</span>
                    </>
                  ) : (
                    <span className="pb-1 text-[15px] font-bold tracking-[0.18em] text-slate-600">NO DATA</span>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-[9px] tracking-widest text-slate-500">
                  <Clock3 className="w-3 h-3" />
                  {active ? fmtUtc(active.updatedAt) : "—"} UTC
                  <span className="text-slate-700">·</span>
                  {latest ? fmtMissionTime(latest.missionTime) : "T+ --:--"}
                </div>
              </div>
              <div className="rounded border border-white/10 bg-white/[0.03] p-2 text-center shrink-0">
                <Gauge className="mx-auto w-4 h-4 text-orange-300" />
                <div className="mt-1 text-[8px] tracking-widest text-slate-500">FULL SCALE</div>
                <div className="mono-num text-[11px] font-bold text-slate-200">{cfg.maxValue}</div>
              </div>
            </div>

            <div className="mt-3">
              <div className="flex items-center justify-between text-[8px] font-semibold tracking-widest text-slate-500">
                <span>0 {active?.unit ?? cfg.unit}</span>
                <span>{cfg.maxValue} {active?.unit ?? cfg.unit}</span>
              </div>
              <div className="relative mt-1">
                <Meter value={active?.current ?? 0} max={cfg.maxValue} color="#fb923c" height={8} />
                {active && (
                  <>
                    <span className="absolute top-0 h-2 w-px bg-emerald-300/80" style={{ left: `${Math.min(100, (active.min / cfg.maxValue) * 100)}%` }} title={`min ${active.min.toFixed(1)}`} />
                    <span className="absolute top-0 h-2 w-px bg-rose-300/80" style={{ left: `${Math.min(100, (active.max / cfg.maxValue) * 100)}%` }} title={`max ${active.max.toFixed(1)}`} />
                  </>
                )}
              </div>
              <div className="mt-1 flex justify-between text-[8px] tracking-wider text-slate-600">
                <span>MIN {active ? active.min.toFixed(1) : "—"}</span>
                <span>AVG {active ? active.avg.toFixed(1) : "—"}</span>
                <span>MAX {active ? active.max.toFixed(1) : "—"}</span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2.5">
              <Stat label="Minimum" value={active ? active.min.toFixed(1) : "—"} unit={active?.unit} size="sm" tone="ok" />
              <Stat label="Maximum" value={active ? active.max.toFixed(1) : "—"} unit={active?.unit} size="sm" tone="crit" />
              <Stat label="Average" value={active ? active.avg.toFixed(1) : "—"} unit={active?.unit} size="sm" tone="info" />
              <Stat label="Samples" value={active ? active.samples.toLocaleString() : "0"} size="sm" tone="muted" />
            </div>

            <div className="mt-2.5 rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
              <Readout
                rows={[
                  { k: "Measurand", v: cfg.gas || "unspecified", tone: "text-slate-300" },
                  { k: "Calibration", v: `×${activeCal.slope} ${activeCal.offset >= 0 ? "+" : "−"} ${Math.abs(activeCal.offset)}`, tone: "text-slate-300" },
                  { k: "Sensor status", v: noSensor ? "NOT CONNECTED" : stale ? "STALE" : "ONLINE", tone: noSensor ? "text-slate-500" : stale ? "text-amber-300" : "text-emerald-300" },
                ]}
              />
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-8" title="Concentration History" icon={Radio} dense
          right={
            channels.length > 1 ? (
              <div className="flex items-center gap-1">
                {channels.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setSelectedChannel(c.id)}
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold tracking-widest ${(selectedChannel === c.id || (selectedChannel === "__primary" && c.id === channels[0].id)) ? "bg-orange-400 text-[#1a0d02]" : "bg-white/5 text-slate-400 hover:text-white"}`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-[8px] tracking-widest text-slate-500">{windowed.length} PTS · {windowSec === -1 ? "FULL" : `${windowSec}s`}</span>
            )
          }>
          <div className="p-2">
            {noSensor ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Droplets className="w-6 h-6 text-slate-600" />
                <div className="mt-2 text-[10px] tracking-[0.2em] font-bold text-slate-500">NO PPM CHANNEL IN TELEMETRY</div>
                <p className="mt-1 max-w-[430px] text-[10px] leading-4 text-slate-600">
                  Publish <span className="mono-num text-slate-400">ppm</span> (number) or{" "}
                  <span className="mono-num text-slate-400">ppmChannels</span> (array of {"{id,name,value,unit}"}) in each packet —
                  or <span className="mono-num text-slate-400">co2</span>, <span className="mono-num text-slate-400">co</span>,
                  <span className="mono-num text-slate-400">nh3</span>, <span className="mono-num text-slate-400">voc</span>,
                  <span className="mono-num text-slate-400">pm25</span> for named channels. Recordings using the same columns replay here too.
                </p>
              </div>
            ) : (
              <TelemetryGraph config={graph} data={chartPackets} height={300} />
            )}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-7" title="Channel Overview" icon={FlaskConical} dense>
          <div className="overflow-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#0b1428]">
                <tr className="text-[9px] tracking-[0.12em] font-bold text-slate-500 uppercase">
                  <th className="px-3 py-1.5">Channel</th>
                  <th className="px-2 py-1.5 text-right">Current</th>
                  <th className="px-2 py-1.5 text-right">Min</th>
                  <th className="px-2 py-1.5 text-right">Max</th>
                  <th className="px-2 py-1.5 text-right">Average</th>
                  <th className="px-2 py-1.5 text-right">Samples</th>
                  <th className="px-3 py-1.5 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="mono-num text-[11px]">
                {channels.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-[10px] tracking-widest text-slate-600">NO CHANNELS REPORTED</td>
                  </tr>
                ) : (
                  channels.map((c) => (
                    <tr key={c.id} className="border-t border-white/[0.04] hover:bg-white/[0.02]">
                      <td className="px-3 py-1.5">
                        <div className="font-bold text-slate-200">{c.name}</div>
                        <div className="text-[9px] text-slate-500">{c.id} · {c.unit}</div>
                      </td>
                      <td className="px-2 py-1.5 text-right text-orange-300 font-bold">{c.current.toFixed(1)}</td>
                      <td className="px-2 py-1.5 text-right text-emerald-300">{c.min.toFixed(1)}</td>
                      <td className="px-2 py-1.5 text-right text-rose-300">{c.max.toFixed(1)}</td>
                      <td className="px-2 py-1.5 text-right text-sky-300">{c.avg.toFixed(1)}</td>
                      <td className="px-2 py-1.5 text-right text-slate-400">{c.samples.toLocaleString()}</td>
                      <td className="px-3 py-1.5 text-right text-slate-500">{fmtUtc(c.updatedAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-5" title="Integration Notes" icon={AlertCircle} dense>
          <div className="p-3 space-y-2 text-[10px] leading-4 text-slate-400">
            <p>
              <span className="font-bold tracking-widest text-slate-300">UNITS ARE PRESERVED.</span> The dashboard never rewrites the unit
              reported by the sensor; the configured unit is used only when a packet has none.
            </p>
            <p>
              <span className="font-bold tracking-widest text-slate-300">CALIBRATION IS DISPLAY-ONLY.</span> Slope/offset affect this screen and
              the mission summary. CSV export always contains the raw measured values, so calibration can be re-applied in post-processing.
            </p>
            <p>
              <span className="font-bold tracking-widest text-slate-300">PM2.5 / PM10 ARE NATIVE.</span> A particulate sensor sends µg/m³ directly, so
              its channel starts at ×1 +0 — nothing rescales it. Only add a slope if you are deliberately correcting the sensor.
            </p>
            <p>
              <span className="font-bold tracking-widest text-slate-300">MQ SENSORS ARE NON-LINEAR.</span> The datasheet response is a power law
              (Rs/R0 → ppm), so slope/offset is a local approximation around the point you calibrated. Publish the ppm value your firmware computed
              and use the channel calibration only to trim it.
            </p>
            <p>
              <span className="font-bold tracking-widest text-slate-300">MULTI-SENSOR.</span> If the payload publishes several channels
              (e.g. MQ-135 and a particulate sensor), each gets its own id, name, unit, history and statistics.
            </p>
            <p className="text-slate-500">
              Minimum / maximum / average are computed over the current buffer ({fmtNum(windowed.length, 0)} samples in the selected window),
              not from a hard-coded range.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
