/**
 * GNSS / recovery.
 *
 * Large ground track, live fix quality and the numbers a recovery team needs.
 */
import { useMemo, useState } from "react";
import { MapPinned, Satellite, Copy, Check, Navigation2, Target } from "lucide-react";
import { useTelemetry } from "@/gcs/TelemetryContext";
import GroundTrack from "@/gcs/GroundTrack";
import { Panel, Pill, Readout, Stat, TelemetryGraph, fmtMissionTime, fmtUtcMs, fmtNum } from "@/gcs/components";
import { GPS_ALTITUDE_GRAPH, SATELLITES_GRAPH } from "@/gcs/graphConfigs";

function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number) {
  const d2r = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * d2r) * Math.cos(lat2 * d2r);
  const x = Math.cos(lat1 * d2r) * Math.sin(lat2 * d2r) - Math.sin(lat1 * d2r) * Math.cos(lat2 * d2r) * Math.cos((lon2 - lon1) * d2r);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export default function GpsTab() {
  const eng = useTelemetry();
  const { packets, latest, stale, flightPlan } = eng;
  const [copied, setCopied] = useState(false);

  const launch = { latitude: flightPlan.launch.latitude, longitude: flightPlan.launch.longitude };

  const geo = useMemo(() => {
    const fixes = packets.filter((p) => p.latitude !== 0 || p.longitude !== 0);
    if (fixes.length === 0) return null;
    const last = fixes[fixes.length - 1];
    const dLat = (last.latitude - launch.latitude) * 111320;
    const dLon = (last.longitude - launch.longitude) * 111320 * Math.cos((launch.latitude * Math.PI) / 180);
    const distance = Math.hypot(dLat, dLon);
    const bearing = bearingDeg(launch.latitude, launch.longitude, last.latitude, last.longitude);
    let maxDistance = 0;
    for (const f of fixes) {
      const a = (f.latitude - launch.latitude) * 111320;
      const b = (f.longitude - launch.longitude) * 111320 * Math.cos((launch.latitude * Math.PI) / 180);
      maxDistance = Math.max(maxDistance, Math.hypot(a, b));
    }
    return { last, distance, bearing, maxDistance, fixes: fixes.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packets, launch.latitude, launch.longitude, eng.derivedKey]);

  const gpsOk = (latest?.gpsSatellites ?? 0) >= 4 && !stale;

  const copyCoords = async () => {
    if (!geo) return;
    const text = `${geo.last.latitude.toFixed(6)}, ${geo.last.longitude.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard may be blocked */
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={gpsOk ? "ok" : "warn"} dot>{gpsOk ? "GNSS LOCKED" : "NO FIX"}</Pill>
        <span className="text-[10px] tracking-widest text-slate-500">
          {latest?.gpsSatellites ?? 0} SATELLITES · {stale ? "TELEMETRY STALE" : "RECEIVING"} · {geo?.fixes.toLocaleString() ?? 0} POSITION FIXES
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={copyCoords}
            disabled={!geo}
            className="flex h-7 items-center gap-1.5 rounded border border-white/10 bg-white/5 px-2 text-[9px] font-bold tracking-widest text-slate-300 hover:text-white disabled:opacity-40"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copied ? "COPIED" : "COPY COORDINATES"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-8" title="Ground Track & Predicted Path" icon={MapPinned} dense
          right={<Pill tone="info">SOLID = FLOWN · DASHED = PREDICTED</Pill>}>
          <GroundTrack packets={packets} revision={eng.derivedKey} prediction={eng.prediction.predicted} launch={launch} height={420} />
        </Panel>

        <div className="col-span-12 lg:col-span-4 space-y-2.5">
          <Panel title="Current Fix" icon={Satellite} dense
            right={<Pill tone={gpsOk ? "ok" : "warn"}>{gpsOk ? "VALID" : "NO FIX"}</Pill>}>
            <div className="p-3">
              <div className="grid grid-cols-2 gap-2">
                <Stat label="Latitude" value={latest ? latest.latitude.toFixed(6) : "—"} unit="°" size="md" tone="info" />
                <Stat label="Longitude" value={latest ? latest.longitude.toFixed(6) : "—"} unit="°" size="md" tone="info" />
                <Stat label="GNSS altitude" value={fmtNum(latest?.gpsAltitude, 1)} unit="m" size="md" />
                <Stat label="Barometric" value={fmtNum(latest?.altitude, 1)} unit="m" size="md" tone="muted" />
                <Stat label="Satellites" value={latest?.gpsSatellites ?? "—"} unit="sats" size="md" tone={gpsOk ? "ok" : "warn"} />
                <Stat label="Last fix" value={latest ? fmtUtcMs(latest.timestamp) : "—"} size="sm" tone="muted" />
              </div>
              <div className="mt-2.5 rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
                <Readout
                  rows={[
                    { k: "Launch / GS", v: `${launch.latitude.toFixed(5)}, ${launch.longitude.toFixed(5)}` },
                    { k: "Distance from GS", v: geo ? `${geo.distance.toFixed(0)} m` : "—", tone: "text-sky-300" },
                    { k: "Bearing from GS", v: geo ? `${geo.bearing.toFixed(0)}°` : "—" },
                    { k: "Max range", v: geo ? `${geo.maxDistance.toFixed(0)} m` : "—" },
                    { k: "Fix age", v: latest?.timestamp ? `${Math.max(0, (Date.now() - latest.timestamp) / 1000).toFixed(1)}s` : "—" },
                  ]}
                />
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-[9px] tracking-widest text-slate-600">
                <Navigation2 className="h-3 w-3" /> BEARING USED FOR RECOVERY WALK-IN
              </div>
            </div>
          </Panel>

          <Panel title="Altitude · Constellation" icon={Target} dense>
            <div className="space-y-1.5 p-1.5">
              <TelemetryGraph config={GPS_ALTITUDE_GRAPH} data={packets} height={150} showLegend={false} />
              <TelemetryGraph config={SATELLITES_GRAPH} data={packets} height={150} showLegend={false} />
            </div>
          </Panel>
        </div>
      </div>

      <Panel title="Recent Fixes" icon={Satellite} dense
        right={<span className="text-[8px] tracking-widest text-slate-500">NEWEST FIRST · LAST 12</span>}>
        <div className="overflow-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                <th className="px-3 py-1.5">Mission time</th>
                <th className="px-2 py-1.5">UTC</th>
                <th className="px-2 py-1.5 text-right">Latitude</th>
                <th className="px-2 py-1.5 text-right">Longitude</th>
                <th className="px-2 py-1.5 text-right">GNSS alt</th>
                <th className="px-2 py-1.5 text-right">Sats</th>
                <th className="px-2 py-1.5">Phase</th>
              </tr>
            </thead>
            <tbody className="mono-num text-[11px]">
              {packets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-[10px] tracking-widest text-slate-600">NO FIXES RECEIVED</td>
                </tr>
              ) : (
                packets.slice(-12).reverse().map((p) => (
                  <tr key={`${p.packetId}-${p.timestamp}`} className="border-t border-white/[0.04]">
                    <td className="px-3 py-1.5 text-slate-400">{fmtMissionTime(p.missionTime)}</td>
                    <td className="px-2 py-1.5 text-slate-500">{fmtUtcMs(p.timestamp)}</td>
                    <td className="px-2 py-1.5 text-right text-slate-200">{p.latitude.toFixed(6)}</td>
                    <td className="px-2 py-1.5 text-right text-slate-200">{p.longitude.toFixed(6)}</td>
                    <td className="px-2 py-1.5 text-right text-slate-300">{p.gpsAltitude.toFixed(1)}</td>
                    <td className={`px-2 py-1.5 text-right ${p.gpsSatellites >= 4 ? "text-emerald-300" : "text-amber-300"}`}>{p.gpsSatellites}</td>
                    <td className="px-2 py-1.5 text-slate-400">{p.state}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
