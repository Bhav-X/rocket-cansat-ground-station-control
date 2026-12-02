import type { TelemetryPacket } from "@/types/telemetry";
import { CSV_HEADERS } from "@/types/telemetry";

function esc(v: string | number): string {
  const s = String(v);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) return `"${s.split('"').join('""')}"`;
  return s;
}

export function exportCsv(packets: TelemetryPacket[], missionName: string) {
  // Build the file in chunks: a 1M-row buffer joined into one JavaScript string
  // is a second full copy of the export and stalls the tab.
  const parts: string[] = [CSV_HEADERS.join(",") + "\n"];
  let chunk: string[] = [];
  for (const p of packets) {
    const r = [
      p.timestamp,
      p.missionTime.toFixed(3),
      p.packetId,
      p.altitude.toFixed(2),
      p.verticalVelocity.toFixed(2),
      p.temperature.toFixed(2),
      p.pressure.toFixed(2),
      p.batteryVoltage.toFixed(2),
      p.batteryCurrent.toFixed(2),
      p.batteryPercentage.toFixed(1),
      p.latitude.toFixed(6),
      p.longitude.toFixed(6),
      p.gpsAltitude.toFixed(1),
      p.gpsSatellites,
      p.accelerationX.toFixed(3),
      p.accelerationY.toFixed(3),
      p.accelerationZ.toFixed(3),
      p.gyroX.toFixed(2),
      p.gyroY.toFixed(2),
      p.gyroZ.toFixed(2),
      p.roll.toFixed(2),
      p.pitch.toFixed(2),
      p.yaw.toFixed(2),
      p.rssi.toFixed(1),
      p.state,
    ];
    chunk.push(r.map(esc).join(","));
    if (chunk.length >= 5000) {
      parts.push(chunk.join("\n") + "\n");
      chunk = [];
    }
  }
  if (chunk.length) parts.push(chunk.join("\n") + "\n");
  const blob = new Blob(parts, { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${missionName.replace(/\s+/g, "_")}_telemetry_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
