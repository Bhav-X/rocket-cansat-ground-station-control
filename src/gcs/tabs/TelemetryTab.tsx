/**
 * Telemetry Tab — Detailed sensor values with data-source labeling.
 * Shows REAL / SIMULATED / PREDICTED for every value.
 */
import { useMemo } from "react";
import {
  Gauge, Activity, Thermometer, Battery, Satellite, Signal,
  Zap, Navigation, RadioReceiver, Download,
} from "lucide-react";
import type { TelemetryPacket } from "@/types/telemetry";
import { fmtNum, dataSourceBadge } from "../components";
import { exportCsv } from "@/gcs/exportCsv";

interface Props {
  latest: TelemetryPacket | null;
  packets: TelemetryPacket[];
  stale: boolean;
  missionName: string;
}

function DataField({ label, value, unit, dec = 2, warn, source, stale }: {
  label: string; value: number | undefined; unit: string; dec?: number;
  warn?: boolean; source?: string; stale?: boolean;
}) {
  const ds = dataSourceBadge(source);
  return (
    <div className="rounded-lg bg-white/[0.03] border border-white/5 px-3 py-2.5 flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[9px] tracking-[0.14em] font-semibold text-zinc-500">{label}</span>
        <span className={`text-[8px] tracking-widest font-bold px-1.5 py-0.5 rounded border ${ds.color}`}>{ds.text}</span>
      </div>
      <div className="flex items-baseline gap-1">
        <span className={`mono-num text-[16px] font-bold ${stale ? "text-zinc-500" : warn ? "text-[#ffca28]" : "text-white"}`}>
          {fmtNum(value, dec)}
        </span>
        <span className="text-[10px] font-semibold text-zinc-500">{unit}</span>
      </div>
    </div>
  );
}

export default function TelemetryTab({ latest, packets, stale, missionName }: Props) {
  const ds = latest?.dataSource ?? "UNKNOWN";

  return (
    <div className="space-y-3">
      {/* Data source banner */}
      <div className="flex items-center gap-2">
        <span className={`text-[11px] tracking-[0.14em] font-bold px-3 py-1.5 rounded-full border ${dataSourceBadge(ds).color}`}>
          ● {ds === "LIVE" ? "LIVE TELEMETRY — MEASURED VALUES" : ds === "SIMULATED" ? "SIMULATION — SYNTHETIC DATA" : ds === "PREDICTED" ? "PREDICTION — ESTIMATED VALUES" : ds === "RECORDED" ? "RECORDED FLIGHT — BLACK-BOX DATA" : "NO DATA SOURCE"}
        </span>
        {stale && <span className="text-[10px] tracking-widest font-bold text-[#ff3d57]">⚠ STALE</span>}
      </div>

      {/* Primary sensors */}
      <div className="gcs-panel rounded-lg overflow-hidden">
        <div className="gcs-panel-header px-4 py-2.5 flex items-center justify-between">
          <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200 flex items-center gap-2">
            <Gauge className="w-3.5 h-3.5" /> PRIMARY SENSORS
          </span>
          <button onClick={() => exportCsv(packets, missionName)} className="h-6 px-2 rounded bg-white/5 border border-white/10 text-[10px] font-bold tracking-widest text-zinc-300 hover:bg-white/10 flex items-center gap-1">
            <Download className="w-3 h-3" /> CSV
          </button>
        </div>
        <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          <DataField label="ALTITUDE" value={latest?.altitude} unit="m" dec={1} source={ds} stale={stale} />
          <DataField label="VERT VELOCITY" value={latest?.verticalVelocity} unit="m/s" dec={2} source={ds} stale={stale} />
          <DataField label="GPS ALTITUDE" value={latest?.gpsAltitude} unit="m" dec={1} source={ds} stale={stale} />
          <DataField label="TEMPERATURE" value={latest?.temperature} unit="°C" dec={1} source={ds} stale={stale} />
          <DataField label="PRESSURE" value={latest?.pressure} unit="kPa" dec={2} source={ds} stale={stale} />
          <DataField label="BATTERY VOLTAGE" value={latest?.batteryVoltage} unit="V" dec={2} warn={latest ? latest.batteryVoltage < 7.0 : false} source={ds} stale={stale} />
          <DataField label="BATTERY CURRENT" value={latest?.batteryCurrent} unit="A" dec={2} source={ds} stale={stale} />
          <DataField label="BATTERY %" value={latest?.batteryPercentage} unit="%" dec={1} source={ds} stale={stale} />
        </div>
      </div>

      {/* GPS */}
      <div className="gcs-panel rounded-lg overflow-hidden">
        <div className="gcs-panel-header px-4 py-2.5 flex items-center gap-2">
          <Satellite className="w-3.5 h-3.5 text-cyan-200" />
          <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">GNSS / POSITION</span>
        </div>
        <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          <DataField label="LATITUDE" value={latest?.latitude} unit="°" dec={6} source={ds} stale={stale} />
          <DataField label="LONGITUDE" value={latest?.longitude} unit="°" dec={6} source={ds} stale={stale} />
          <DataField label="GPS SATELLITES" value={latest?.gpsSatellites} unit="" dec={0} source={ds} stale={stale} />
          <DataField label="SIGNAL (RSSI)" value={latest?.rssi} unit="dBm" dec={1} warn={latest ? latest.rssi < -80 : false} source={ds} stale={stale} />
        </div>
      </div>

      {/* IMU / Accelerometer */}
      <div className="gcs-panel rounded-lg overflow-hidden">
        <div className="gcs-panel-header px-4 py-2.5 flex items-center gap-2">
          <Navigation className="w-3.5 h-3.5 text-cyan-200" />
          <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">IMU / ACCELEROMETER</span>
        </div>
        <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          <DataField label="ACCEL X" value={latest?.accelerationX} unit="m/s²" dec={3} source={ds} stale={stale} />
          <DataField label="ACCEL Y" value={latest?.accelerationY} unit="m/s²" dec={3} source={ds} stale={stale} />
          <DataField label="ACCEL Z" value={latest?.accelerationZ} unit="m/s²" dec={3} source={ds} stale={stale} />
          <DataField label="GYRO X" value={latest?.gyroX} unit="°/s" dec={1} source={ds} stale={stale} />
          <DataField label="GYRO Y" value={latest?.gyroY} unit="°/s" dec={1} source={ds} stale={stale} />
          <DataField label="GYRO Z" value={latest?.gyroZ} unit="°/s" dec={1} source={ds} stale={stale} />
        </div>
      </div>

      {/* Orientation */}
      <div className="gcs-panel rounded-lg overflow-hidden">
        <div className="gcs-panel-header px-4 py-2.5 flex items-center gap-2">
          <RadioReceiver className="w-3.5 h-3.5 text-cyan-200" />
          <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">ORIENTATION</span>
        </div>
        <div className="p-3 grid grid-cols-3 gap-2">
          <DataField label="ROLL" value={latest?.roll} unit="°" dec={1} source={ds} stale={stale} />
          <DataField label="PITCH" value={latest?.pitch} unit="°" dec={1} source={ds} stale={stale} />
          <DataField label="YAW" value={latest?.yaw} unit="°" dec={1} source={ds} stale={stale} />
        </div>
      </div>
    </div>
  );
}
