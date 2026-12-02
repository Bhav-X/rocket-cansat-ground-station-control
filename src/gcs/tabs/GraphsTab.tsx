/**
 * Graph workspace — grouped, zoomable, provenance-aware telemetry plots.
 *
 * Sections mirror how the mission is actually analysed: flight dynamics,
 * environment, gas, GNSS, wind, power and comms. Every chart carries its unit,
 * mission-time axis, tooltip with UTC timestamp, per-series toggles, wheel zoom
 * and drag-pan. Sections that the payload does not support are not shown.
 */
import { useMemo, useState } from "react";
import { BarChart3, Maximize2, Minimize2, TrendingUp, SlidersHorizontal } from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import { TelemetryGraph, filterWindow, fmtMissionTime, Pill, type TimeWindow } from "@/gcs/components";
import { ALTITUDE_GRAPH, buildGraphGroups } from "@/gcs/graphConfigs";
import type { TelemetryPacket } from "@/types/telemetry";

const WINDOWS: TimeWindow[] = [30, 60, 300, 600, -1];

export default function GraphsTab() {
  const eng = useTelemetry();
  const { packets, prediction, isSim } = eng;
  const [section, setSection] = useState<string>("all");
  const [windowSec, setWindowSec] = useState<TimeWindow>(300);
  const [single, setSingle] = useState(false);
  const [showPrediction, setShowPrediction] = useState(false);

  const availability = useMemo(
    () => ({
      ppm: packets.some((p) => p.ppm !== undefined || (p.ppmChannels?.length ?? 0) > 0),
      wind: packets.some((p) => p.windDirection !== undefined),
      windSpeed: packets.some((p) => p.windSpeed !== undefined),
      humidity: packets.some((p) => p.humidity !== undefined),
    }),
    [packets],
  );

  const groups = useMemo(() => buildGraphGroups(availability), [availability]);
  const windowed = useMemo(() => filterWindow(packets, windowSec), [packets, windowSec]);

  const altitudeWithPrediction = useMemo(() => {
    if (!showPrediction || prediction.predicted.length === 0) return windowed;
    const rows: TelemetryPacket[] = windowed.map((p) => ({ ...p }));
    const lastActual = rows[rows.length - 1]?.missionTime ?? 0;
    const future = prediction.predicted.filter((p) => p.missionTime >= lastActual);
    for (const p of future) {
      rows.push({
        ...(windowed[windowed.length - 1] ?? ({} as TelemetryPacket)),
        missionTime: p.missionTime,
        timestamp: Date.now(),
        packetId: 0,
        altitude: Number.NaN,
        gpsAltitude: Number.NaN,
        predictedAltitude: p.altitude,
        dataSource: "PREDICTED",
        state: p.state,
      } as unknown as TelemetryPacket);
    }
    return rows;
  }, [windowed, prediction.predicted, showPrediction]);

  const altitudeConfig = useMemo(
    () =>
      showPrediction
        ? {
            ...ALTITUDE_GRAPH,
            keys: [...ALTITUDE_GRAPH.keys, { k: "predictedAltitude", color: "#c4b5fd", name: "PREDICTED", dash: true }],
          }
        : ALTITUDE_GRAPH,
    [showPrediction],
  );

  const visibleGroups = section === "all" ? groups : groups.filter((g) => g.id === section);
  const totalGraphs = groups.reduce((a, g) => a + g.graphs.length, 0);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
          <button
            onClick={() => setSection("all")}
            className={`px-2.5 py-1 rounded text-[10px] font-bold tracking-widest uppercase ${section === "all" ? "bg-sky-500 text-[#04121a]" : "text-slate-400 hover:text-white"}`}
          >
            All
          </button>
          {groups.map((g) => (
            <button
              key={g.id}
              onClick={() => setSection(g.id)}
              className={`px-2.5 py-1 rounded text-[10px] font-bold tracking-widest uppercase ${section === g.id ? "bg-sky-500 text-[#04121a]" : "text-slate-400 hover:text-white"}`}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded border border-white/10 bg-[#0b1428] p-0.5">
          {WINDOWS.map((w) => (
            <button
              key={String(w)}
              onClick={() => setWindowSec(w)}
              className={`px-2 py-0.5 rounded text-[10px] mono-num font-semibold ${windowSec === w ? "bg-white text-[#0a1430]" : "text-slate-400 hover:text-white"}`}
            >
              {w === -1 ? "ALL" : w >= 60 ? `${w / 60}M` : `${w}S`}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <Pill tone={eng.playback ? "record" : isSim ? "warn" : "ok"} dot>
            {eng.playback ? "RECORDED" : isSim ? "SIM DATA" : "LIVE DATA"}
          </Pill>
          <button
            onClick={() => setShowPrediction((v) => !v)}
            disabled={prediction.predicted.length === 0}
            className={`h-7 px-2 rounded border text-[9px] font-bold tracking-widest flex items-center gap-1 disabled:opacity-40 ${showPrediction ? "border-violet-400/40 bg-violet-500/15 text-violet-200" : "border-white/10 bg-white/5 text-slate-400 hover:text-white"}`}
            title="Overlay the physics prediction on the altitude chart"
          >
            <TrendingUp className="w-3 h-3" /> PREDICTION
          </button>
          <button
            onClick={() => setSingle((v) => !v)}
            className="h-7 px-2 rounded border border-white/10 bg-white/5 text-[9px] font-bold tracking-widest text-slate-400 hover:text-white flex items-center gap-1"
            title={single ? "Show all graphs" : "Focus a single graph"}
          >
            {single ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            {single ? "GRID" : "FOCUS"}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 px-1 text-[9px] tracking-widest text-slate-600">
        <SlidersHorizontal className="w-3 h-3" />
        <span>{windowed.length.toLocaleString()} POINTS IN WINDOW · {totalGraphs} CHARTS · SCROLL = ZOOM · DRAG = PAN · DOUBLE-CLICK = RESET</span>
        <span className="ml-auto mono-num">{fmtMissionTime(windowed[0]?.missionTime ?? 0)} → {fmtMissionTime(windowed[windowed.length - 1]?.missionTime ?? 0)}</span>
      </div>

      {visibleGroups.map((group) => (
        <div key={group.id} className="space-y-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-3.5 h-3.5 text-sky-400/70" />
            <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-300">{group.label}</h3>
            <span className="text-[9px] tracking-widest text-slate-600">{group.hint}</span>
            <span className="ml-auto text-[9px] mono-num text-slate-600">{group.graphs.length} CHARTS</span>
          </div>
          <div className={`grid grid-cols-12 gap-2.5 ${single ? "" : ""}`}>
            {group.graphs.map((config) => {
              const isAltitude = config.title === ALTITUDE_GRAPH.title;
              const isSingle = single && section !== "all";
              return (
                <div key={`${group.id}-${config.title}`} className={isSingle ? "col-span-12" : "col-span-12 xl:col-span-6"}>
                  <TelemetryGraph
                    config={isAltitude ? altitudeConfig : config}
                    data={isAltitude ? altitudeWithPrediction : windowed}
                    height={isSingle ? 520 : 230}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <div className="rounded border border-white/[0.06] bg-white/[0.015] px-3 py-2 text-[9px] leading-4 tracking-wider text-slate-600">
        {availability.ppm || availability.humidity || availability.wind ? (
          <>OPTIONAL SECTIONS ARE DRIVEN BY THE PAYLOAD: {availability.humidity ? "HUMIDITY " : ""}{availability.ppm ? "PPM " : ""}{availability.wind ? "WIND DIRECTION " : ""}{availability.windSpeed ? "WIND SPEED " : ""}DETECTED.</>
        ) : (
          <>NO HUMIDITY / PPM / WIND CHANNELS IN THIS TELEMETRY — THOSE SECTIONS ARE HIDDEN RATHER THAN FILLED WITH PLACEHOLDERS.</>
        )}
      </div>
    </div>
  );
}
