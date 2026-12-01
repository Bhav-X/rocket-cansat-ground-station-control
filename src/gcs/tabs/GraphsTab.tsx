/**
 * Graphs Tab — Selectable individual graphs with actual vs predicted overlay.
 */
import { useState, useMemo } from "react";
import {
  BarChart3, Maximize2, TrendingUp,
} from "lucide-react";
import type { TelemetryPacket, FlightPlan, PredictionState } from "@/types/telemetry";
import { TelemetryGraph, type GraphConfig, type TimeWindow } from "../components";

interface Props {
  packets: TelemetryPacket[];
  flightPlan: FlightPlan;
  prediction: PredictionState;
  timeWindow: TimeWindow;
}

const ALL_GRAPHS: GraphConfig[] = [
  { title: "ALTITUDE", unit: "m", keys: [{ k: "altitude", color: "#00e5ff", name: "ALT" }, { k: "gpsAltitude", color: "rgba(0,229,255,0.35)", name: "GPS ALT" }] },
  { title: "VELOCITY", unit: "m/s", keys: [{ k: "verticalVelocity", color: "#00e676", name: "VEL" }] },
  { title: "ACCELERATION", unit: "m/s²", keys: [{ k: "accelerationX", color: "#ff3d57", name: "AX" }, { k: "accelerationY", color: "#00e5ff", name: "AY" }, { k: "accelerationZ", color: "#00e676", name: "AZ" }] },
  { title: "TEMPERATURE", unit: "°C", keys: [{ k: "temperature", color: "#ffca28", name: "TEMP" }] },
  { title: "PRESSURE", unit: "kPa", keys: [{ k: "pressure", color: "#a78bfa", name: "PRES" }] },
  { title: "BATTERY", unit: "V / A", keys: [{ k: "batteryVoltage", color: "#00e676", name: "VOLT" }, { k: "batteryCurrent", color: "rgba(255,202,40,0.9)", name: "CURR" }] },
  { title: "GYROSCOPE", unit: "°/s", keys: [{ k: "gyroX", color: "#ff3d57", name: "GX" }, { k: "gyroY", color: "#00e5ff", name: "GY" }, { k: "gyroZ", color: "#ffca28", name: "GZ" }] },
  { title: "ORIENTATION", unit: "°", keys: [{ k: "roll", color: "#ff3d57", name: "ROLL" }, { k: "pitch", color: "#00e5ff", name: "PITCH" }, { k: "yaw", color: "#00e676", name: "YAW" }] },
  { title: "SIGNAL", unit: "dBm", keys: [{ k: "rssi", color: "#00e5ff", name: "RSSI" }] },
];

type ViewMode = "grid" | "single";

export default function GraphsTab({ packets, flightPlan, prediction, timeWindow }: Props) {
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [selectedGraph, setSelectedGraph] = useState(0);
  const [expandedGraph, setExpandedGraph] = useState<string | null>(null);

  // Merge actual + predicted altitude for overlay chart
  const mergedAltitude = useMemo(() => {
    if (prediction.predicted.length === 0) return packets;
    // Create predicted packet entries for chart overlay
    const predPackets: TelemetryPacket[] = prediction.predicted.map(p => ({
      timestamp: Date.now() + (p.missionTime - (packets[0]?.missionTime ?? 0)) * 1000,
      packetId: 0,
      missionTime: p.missionTime,
      dataSource: "PREDICTED" as const,
      altitude: p.altitude,
      verticalVelocity: p.velocity,
      temperature: 0,
      pressure: 0,
      batteryVoltage: 0,
      batteryCurrent: 0,
      batteryPercentage: 0,
      latitude: p.latitude,
      longitude: p.longitude,
      gpsAltitude: p.altitude,
      gpsSatellites: 0,
      accelerationX: 0,
      accelerationY: 0,
      accelerationZ: p.acceleration,
      gyroX: 0,
      gyroY: 0,
      gyroZ: 0,
      roll: 0,
      pitch: 0,
      yaw: 0,
      rssi: 0,
      state: p.state,
    }));
    return [...packets, ...predPackets];
  }, [packets, prediction.predicted]);

  const windowedData = useMemo(() => {
    if (timeWindow === -1) return mergedAltitude;
    const cutoff = Date.now() - timeWindow * 1000;
    return mergedAltitude.filter(p => p.timestamp >= cutoff);
  }, [mergedAltitude, timeWindow]);

  const expandedConfig = expandedGraph ? ALL_GRAPHS.find(g => g.title === expandedGraph) : null;

  return (
    <div className="space-y-3">
      {/* Controls */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1 bg-[#0f1a2e] rounded-md p-0.5 border border-white/10">
          <button onClick={() => setViewMode("grid")} className={`px-3 py-1.5 rounded text-[11px] font-bold tracking-widest ${viewMode === "grid" ? "bg-cyan-500 text-[#031018]" : "text-zinc-400 hover:text-white"}`}>
            GRID
          </button>
          <button onClick={() => setViewMode("single")} className={`px-3 py-1.5 rounded text-[11px] font-bold tracking-widest ${viewMode === "single" ? "bg-cyan-500 text-[#031018]" : "text-zinc-400 hover:text-white"}`}>
            SINGLE
          </button>
        </div>
        {viewMode === "single" && (
          <div className="flex items-center gap-1 flex-wrap">
            {ALL_GRAPHS.map((g, i) => (
              <button
                key={g.title}
                onClick={() => setSelectedGraph(i)}
                className={`px-2.5 py-1 rounded text-[10px] font-bold tracking-widest ${selectedGraph === i ? "bg-white text-[#0a1430]" : "bg-white/5 border border-white/10 text-zinc-400 hover:text-white"}`}
              >
                {g.title}
              </button>
            ))}
          </div>
        )}
        {prediction.predicted.length > 0 && (
          <span className="text-[9px] tracking-widest font-bold px-2 py-1 rounded border bg-sky-500/10 border-sky-500/20 text-sky-300">
            PREDICTION AVAILABLE
          </span>
        )}
      </div>

      {/* Graph grid */}
      {viewMode === "grid" ? (
        <div className="grid grid-cols-12 gap-3">
          {ALL_GRAPHS.map((g) => (
            <div key={g.title} className="col-span-12 md:col-span-6 xl:col-span-4">
              <TelemetryGraph
                config={g}
                data={windowedData}
                height={168}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="w-full" style={{ height: "calc(100vh - 240px)", minHeight: 400 }}>
          <TelemetryGraph
            config={ALL_GRAPHS[selectedGraph]}
            data={windowedData}
            height={Math.max(400, window.innerHeight - 240)}
          />
        </div>
      )}
    </div>
  );
}
