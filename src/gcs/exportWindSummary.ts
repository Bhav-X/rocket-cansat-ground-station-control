/**
 * Small CSV for the derived descent-drift wind.
 *
 * Kept separate from the packet export on purpose: adding mission-level values
 * as repeated columns in every packet row would corrupt a data file that is
 * meant to round-trip back through the importer.
 */
import type { DescentWindSummary } from "@/types/telemetry";

function esc(v: string | number): string {
  const s = String(v);
  return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportWindSummaryCsv(
  wind: DescentWindSummary,
  missionName: string,
  sourceLabel: string,
) {
  const rows: Array<[string, string | number, string, string]> = [
    ["metric", "value", "unit", "note"],
    ["derived_from", sourceLabel, "", "GPS descent drift, apogee to landing"],
    ["wind_from_direction", wind.fromDirection.toFixed(0), "deg", "meteorological — direction the wind comes FROM"],
    ["drift_direction", wind.driftDirection.toFixed(0), "deg", "bearing the vehicle drifted toward"],
    ["wind_speed", wind.speed.toFixed(2), "m/s", "depth-averaged descent wind"],
    ["drift_distance", wind.driftM.toFixed(1), "m", "horizontal displacement apogee to landing"],
    ["descent_duration", wind.durationSec.toFixed(1), "s", "window used for the fit"],
    ["fixes", wind.fixes, "count", "descent fixes with >= 4 satellites"],
  ];
  const csv = rows.map((r) => r.map(esc).join(",")).join("\n") + "\n";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${missionName.replace(/\s+/g, "_")}_derived_wind_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
