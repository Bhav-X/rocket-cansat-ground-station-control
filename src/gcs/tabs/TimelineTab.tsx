/**
 * Mission timeline + event log.
 *
 * The timeline is derived purely from received packets (first/last timestamp of
 * each phase), so it is accurate for live flights and identical for replays.
 * Events come from the engine's event log with category filtering.
 */
import { useMemo, useState } from "react";
import { Clock3, ListOrdered, AlertTriangle, Info, Search, Target, Timer, Radio, Zap } from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import { Panel, PhaseTimeline, Pill, Stat, fmtClock, fmtMissionTime, fmtUtcMs } from "@/gcs/components";
import { STATE_COLORS } from "@/types/telemetry";

const CATEGORIES = ["ALL", "FLIGHT", "LINK", "GPS", "POWER", "SENSOR", "CMD", "PLAYBACK", "SYSTEM"] as const;

export default function TimelineTab() {
  const eng = useTelemetry();
  const { phases, packets, alerts, sessionSummary, playback, latest } = eng;
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("ALL");
  const [query, setQuery] = useState("");

  const events = useMemo(() => {
    return alerts.filter((a) => {
      if (category !== "ALL" && a.category !== category) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return a.message.toLowerCase().includes(q) || a.level.toLowerCase().includes(q);
      }
      return true;
    });
  }, [alerts, category, query]);

  const total = phases.length ? phases[phases.length - 1].end - phases[0].start : 0;
  const summary = sessionSummary;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={playback ? "record" : eng.isSim ? "warn" : "ok"} dot>
          {playback ? "RECORDED FLIGHT" : eng.isSim ? "SIMULATED FLIGHT" : "LIVE FLIGHT"}
        </Pill>
        <span className="text-[10px] tracking-widest text-slate-500">
          {phases.length} PHASES · {alerts.length} EVENTS · {packets.length.toLocaleString()} PACKETS
        </span>
        <span className="ml-auto mono-num text-[10px] text-slate-500">
          {latest ? `NOW ${fmtMissionTime(latest.missionTime)}` : "NO DATA"}
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="gcs-panel rounded-lg px-3 py-2.5">
          <Stat label="Flight duration" value={fmtClock(total)} size="lg" icon={Timer} sub={total > 0 ? `${(total / 60).toFixed(1)} min elapsed` : "awaiting data"} />
        </div>
        <div className="gcs-panel rounded-lg px-3 py-2.5">
          <Stat label="Apogee" value={summary ? summary.apogee.toFixed(0) : "—"} unit="m" size="lg" tone="info" icon={Target} sub={summary ? `at ${fmtMissionTime(summary.apogeeTime)}` : "—"} />
        </div>
        <div className="gcs-panel rounded-lg px-3 py-2.5">
          <Stat label="Packets" value={packets.length.toLocaleString()} size="lg" icon={ListOrdered} sub={summary ? `${summary.sampleHz.toFixed(1)} Hz sample rate` : "—"} />
        </div>
        <div className="gcs-panel rounded-lg px-3 py-2.5">
          <Stat label="Phase" value={latest?.state ?? "STANDBY"} size="lg" mono={false} tone="default" icon={Radio}
            sub={latest ? `entered ${fmtMissionTime(phases[phases.length - 1]?.start ?? 0)}` : "—"} />
        </div>
      </div>

      <Panel title="Mission Timeline" icon={Clock3} dense
        right={<span className="text-[8px] tracking-widest text-slate-500">DERIVED FROM RECEIVED PACKETS</span>}>
        <div className="p-3">
          <PhaseTimeline segments={phases} currentTime={latest?.missionTime} total={Math.max(total, 1)} />
          <div className="mt-3 overflow-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                  <th className="px-2 py-1.5">Phase</th>
                  <th className="px-2 py-1.5">Entered</th>
                  <th className="px-2 py-1.5">Exited</th>
                  <th className="px-2 py-1.5 text-right">Duration</th>
                  <th className="px-2 py-1.5">Share of flight</th>
                </tr>
              </thead>
              <tbody className="mono-num text-[11px]">
                {phases.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-2 py-6 text-center text-[10px] tracking-widest text-slate-600">NO PHASE DATA YET</td>
                  </tr>
                ) : (
                  phases.map((p, i) => {
                    const dur = p.end - p.start;
                    return (
                      <tr key={`${p.state}-${i}`} className="border-t border-white/[0.04]">
                        <td className="px-2 py-1.5">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-sm" style={{ background: STATE_COLORS[p.state] ?? "#64748b" }} />
                            <span className="font-bold tracking-wider text-slate-200">{p.state}</span>
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-slate-300">{fmtMissionTime(p.start)}</td>
                        <td className="px-2 py-1.5 text-slate-400">{fmtMissionTime(p.end)}</td>
                        <td className="px-2 py-1.5 text-right text-slate-300">{dur.toFixed(1)}s</td>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-32 rounded-full bg-white/[0.05] overflow-hidden">
                              <div className="h-full rounded-full" style={{ width: `${total > 0 ? Math.min(100, (dur / total) * 100) : 0}%`, background: STATE_COLORS[p.state] ?? "#64748b" }} />
                            </div>
                            <span className="text-[9px] text-slate-500">{total > 0 ? ((dur / total) * 100).toFixed(0) : 0}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-8" title="Event Log" icon={ListOrdered} dense
          right={<span className="mono-num text-[10px] text-slate-500">{events.length}/{alerts.length}</span>}>
          <div className="flex flex-wrap items-center gap-1 border-b border-white/[0.06] px-2 py-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`rounded px-1.5 py-0.5 text-[9px] font-bold tracking-widest ${category === c ? "bg-white text-[#0a1430]" : "bg-white/5 text-slate-400 hover:text-white"}`}
              >
                {c}
              </button>
            ))}
            <div className="relative ml-auto">
              <Search className="absolute left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search events"
                className="h-6 w-36 rounded border border-white/10 bg-[#040a16] pl-6 pr-2 text-[10px] text-white placeholder:text-slate-600 focus:border-sky-400/40 focus:outline-none"
              />
            </div>
          </div>
          <div className="max-h-[420px] overflow-auto custom-scrollbar">
            {events.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10">
                <Info className="h-5 w-5 text-slate-600" />
                <div className="mt-2 text-[10px] tracking-widest text-slate-600">NO EVENTS IN THIS FILTER</div>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#0b1428]">
                  <tr className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                    <th className="px-2 py-1.5">Mission</th>
                    <th className="px-2 py-1.5">UTC</th>
                    <th className="px-2 py-1.5">Level</th>
                    <th className="px-2 py-1.5">Category</th>
                    <th className="px-2 py-1.5">Event</th>
                  </tr>
                </thead>
                <tbody className="text-[11px]">
                  {events.map((a) => (
                    <tr key={a.id} className="border-t border-white/[0.04] hover:bg-white/[0.02]">
                      <td className="px-2 py-1.5 mono-num text-slate-400 whitespace-nowrap">{fmtMissionTime(a.missionTime)}</td>
                      <td className="px-2 py-1.5 mono-num text-slate-600 whitespace-nowrap">{a.time}</td>
                      <td className="px-2 py-1.5">
                        <span className={`inline-flex items-center gap-1 text-[9px] font-bold tracking-widest ${
                          a.level === "ERROR" || a.level === "CRITICAL" ? "text-rose-300" : a.level === "WARNING" ? "text-amber-300" : "text-sky-300"
                        }`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${a.level === "ERROR" || a.level === "CRITICAL" ? "bg-rose-400" : a.level === "WARNING" ? "bg-amber-400" : "bg-sky-400"}`} />
                          {a.level}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-[9px] font-bold tracking-widest text-slate-500">{a.category ?? "SYSTEM"}</td>
                      <td className="px-2 py-1.5 text-slate-300">{a.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-4" title="Recorded Statistics" icon={Target} dense
          right={<Pill tone={playback ? "record" : "neutral"}>{playback ? "RECORDING" : "SESSION"}</Pill>}>
          <div className="p-3">
            {!summary ? (
              <div className="py-8 text-center text-[10px] tracking-widest text-slate-600">AWAITING TELEMETRY</div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Apogee" value={summary.apogee.toFixed(1)} unit="m" size="md" tone="info" />
                  <Stat label="Duration" value={fmtClock(summary.duration)} size="md" />
                  <Stat label="Max climb" value={summary.maxAscentVelocity.toFixed(2)} unit="m/s" size="md" tone="ok" />
                  <Stat label="Max descent" value={summary.maxDescentVelocity.toFixed(2)} unit="m/s" size="md" tone="warn" />
                  <Stat label="Min battery" value={summary.minBattery !== null ? summary.minBattery.toFixed(2) : "—"} unit="V" size="md" />
                  <Stat label="GNSS lock" value={`${summary.gpsLockPct.toFixed(0)}%`} size="md" />
                </div>
                <div className="rounded border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-[10px] leading-4 text-slate-500">
                  <div className="flex items-center gap-1.5 font-bold tracking-widest text-slate-400">
                    <AlertTriangle className="h-3 w-3 text-amber-300" /> PROVENANCE
                  </div>
                  {playback
                    ? "These statistics are computed from the imported recording — no live data is mixed in."
                    : eng.isSim
                      ? "These statistics are computed from simulated packets. They are not a real flight record."
                      : "These statistics are computed from packets received during this live session."}
                </div>
                <div className="flex items-center gap-1.5 text-[9px] tracking-widest text-slate-600">
                  <Zap className="h-3 w-3" /> {fmtUtcMs(packets[0]?.timestamp)} → {fmtUtcMs(packets[packets.length - 1]?.timestamp)}
                </div>
              </div>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
