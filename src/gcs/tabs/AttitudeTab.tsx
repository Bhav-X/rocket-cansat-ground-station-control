/**
 * Attitude Tab — Orientation visualization with artificial horizon, IMU status, and angular velocity.
 */
import { useRef, useEffect } from "react";
import { Navigation, RotateCcw, ArrowUpDown } from "lucide-react";
import type { TelemetryPacket } from "@/types/telemetry";
import { fmtNum, stateColor } from "../components";

interface Props {
  latest: TelemetryPacket | null;
  stale: boolean;
}

function AttitudeCanvas({ roll, pitch }: { roll: number; pitch: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let raf = 0;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = c.getBoundingClientRect();
      c.width = rect.width * dpr;
      c.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = rect.width;
      const h = rect.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) / 2 - 12;

      ctx.clearRect(0, 0, w, h);

      // Sky/ground background
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(cx, cy);
      ctx.rotate((-roll * Math.PI) / 180);

      // Sky
      ctx.fillStyle = "#1e3a5f";
      ctx.fillRect(-r - 20, -r - 20 - pitch * 1.5, r * 2 + 40, r + 20 + pitch * 1.5);
      // Ground
      ctx.fillStyle = "#2d4a1f";
      ctx.fillRect(-r - 20, 0, r * 2 + 40, r + 20);
      // Horizon line
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r - 20, 0);
      ctx.lineTo(r + 20, 0);
      ctx.stroke();
      // Pitch ladder
      for (let deg = -30; deg <= 30; deg += 10) {
        if (deg === 0) continue;
        const y = -deg * 1.5;
        const lw = deg % 20 === 0 ? 40 : 24;
        ctx.strokeStyle = "rgba(255,255,255,0.4)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-lw, y);
        ctx.lineTo(lw, y);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.font = "9px JetBrains Mono, monospace";
        ctx.textAlign = "left";
        ctx.fillText(`${deg}°`, lw + 4, y + 3);
      }
      ctx.restore();

      // Fixed aircraft reference (center wings)
      ctx.strokeStyle = "#00e5ff";
      ctx.lineWidth = 2.5;
      ctx.shadowColor = "rgba(0,229,255,0.5)";
      ctx.shadowBlur = 6;
      // Left wing
      ctx.beginPath();
      ctx.moveTo(cx - 40, cy);
      ctx.lineTo(cx - 14, cy);
      ctx.lineTo(cx - 14, cy + 6);
      ctx.stroke();
      // Right wing
      ctx.beginPath();
      ctx.moveTo(cx + 40, cy);
      ctx.lineTo(cx + 14, cy);
      ctx.lineTo(cx + 14, cy + 6);
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Center dot
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fillStyle = "#00e5ff";
      ctx.fill();

      // Border ring
      ctx.strokeStyle = "rgba(0,229,255,0.3)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1, 0, Math.PI * 2);
      ctx.stroke();

      // Roll indicator arc at top
      ctx.save();
      ctx.translate(cx, cy);
      for (const angle of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
        const rad = ((angle - 90) * Math.PI) / 180;
        const inner = r - 6;
        const outer = angle % 30 === 0 ? r + 6 : r;
        ctx.strokeStyle = angle === 0 ? "#ff3d57" : "rgba(255,255,255,0.3)";
        ctx.lineWidth = angle === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
        ctx.lineTo(Math.cos(rad) * outer, Math.sin(rad) * outer);
        ctx.stroke();
      }
      // Current roll pointer
      const rollRad = ((roll - 90) * Math.PI) / 180;
      ctx.fillStyle = "#00e5ff";
      ctx.beginPath();
      ctx.moveTo(Math.cos(rollRad) * (r - 10), Math.sin(rollRad) * (r - 10));
      ctx.lineTo(Math.cos(rollRad - 0.08) * (r - 2), Math.sin(rollRad - 0.08) * (r - 2));
      ctx.lineTo(Math.cos(rollRad + 0.08) * (r - 2), Math.sin(rollRad + 0.08) * (r - 2));
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      raf = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [roll, pitch]);

  return <canvas ref={canvasRef} className="w-full h-full" style={{ width: "100%", height: "100%" }} />;
}

export default function AttitudeTab({ latest, stale }: Props) {
  const roll = latest?.roll ?? 0;
  const pitch = latest?.pitch ?? 0;
  const yaw = latest?.yaw ?? 0;

  return (
    <div className="space-y-3">
      {/* Main attitude display */}
      <div className="grid grid-cols-12 gap-3">
        {/* Artificial Horizon */}
        <div className="col-span-12 lg:col-span-5">
          <div className="gcs-panel rounded-lg overflow-hidden">
            <div className="gcs-panel-header px-3 py-2 flex items-center justify-between">
              <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200 flex items-center gap-2">
                <Navigation className="w-3.5 h-3.5" /> ARTIFICIAL HORIZON
              </span>
              <span className={`text-[10px] tracking-widest font-bold px-2 py-1 rounded border ${stale ? "bg-amber-500/15 border-amber-500/20 text-amber-300" : "bg-emerald-500/15 border-emerald-500/20 text-emerald-300"}`}>
                ● {stale ? "STALE" : latest?.dataSource === "LIVE" ? "LIVE" : latest?.dataSource === "SIMULATED" ? "SIM" : "NOMINAL"}
              </span>
            </div>
            <div className="aspect-square max-h-[360px] mx-auto p-4 bg-[#060d1e]">
              <AttitudeCanvas roll={roll} pitch={pitch} />
            </div>
            <div className="px-4 py-3 border-t border-white/10 grid grid-cols-3 gap-4 text-center">
              {[
                { label: "ROLL", value: roll, unit: "°" },
                { label: "PITCH", value: pitch, unit: "°" },
                { label: "YAW", value: yaw, unit: "°" },
              ].map(axis => (
                <div key={axis.label}>
                  <div className="text-[9px] tracking-[0.14em] font-semibold text-zinc-500">{axis.label}</div>
                  <div className="mono-num text-[18px] font-bold text-white">
                    {axis.value > 0 ? "+" : ""}{fmtNum(axis.value, 1)}
                    <span className="text-[10px] text-zinc-500">{axis.unit}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* IMU + Angular Velocity */}
        <div className="col-span-12 lg:col-span-7 flex flex-col gap-3">
          {/* Orientation gauges */}
          <div className="gcs-panel rounded-lg overflow-hidden">
            <div className="gcs-panel-header px-3 py-2 flex items-center gap-2">
              <RotateCcw className="w-3.5 h-3.5 text-cyan-200" />
              <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">ORIENTATION DETAIL</span>
            </div>
            <div className="p-3 grid grid-cols-3 gap-3">
              {[
                { label: "ROLL", value: roll, max: 180, color: "#ff3d57" },
                { label: "PITCH", value: pitch, max: 90, color: "#00e5ff" },
                { label: "YAW", value: yaw, max: 360, color: "#00e676" },
              ].map(g => {
                const pct = Math.abs(g.value) / g.max;
                return (
                  <div key={g.label} className="rounded-lg bg-white/[0.04] border border-white/5 p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[9px] tracking-[0.14em] font-bold text-zinc-400">{g.label}</span>
                      <span className="mono-num text-[14px] font-bold text-white">
                        {g.value > 0 ? "+" : ""}{fmtNum(g.value, 1)}°
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-800 border border-white/5 overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-300" style={{
                        width: `${Math.min(100, pct * 100)}%`,
                        background: g.color,
                        boxShadow: `0 0 6px ${g.color}40`,
                      }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Angular velocity */}
          <div className="gcs-panel rounded-lg overflow-hidden">
            <div className="gcs-panel-header px-3 py-2 flex items-center gap-2">
              <ArrowUpDown className="w-3.5 h-3.5 text-cyan-200" />
              <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">ANGULAR VELOCITY (GYRO)</span>
            </div>
            <div className="p-3 grid grid-cols-3 gap-3">
              {[
                { label: "GYRO X", value: latest?.gyroX, unit: "°/s", color: "#ff3d57" },
                { label: "GYRO Y", value: latest?.gyroY, unit: "°/s", color: "#00e5ff" },
                { label: "GYRO Z", value: latest?.gyroZ, unit: "°/s", color: "#00e676" },
              ].map(g => (
                <div key={g.label} className="rounded-lg bg-white/[0.04] border border-white/5 p-3">
                  <div className="text-[9px] tracking-[0.14em] font-bold text-zinc-400">{g.label}</div>
                  <div className="mono-num text-[16px] font-bold text-white mt-1">
                    {fmtNum(g.value, 1)}
                    <span className="text-[10px] text-zinc-500"> {g.unit}</span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-200" style={{
                      width: `${Math.min(100, Math.abs(g.value ?? 0) / 30 * 100)}%`,
                      background: g.color,
                    }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Acceleration */}
          <div className="gcs-panel rounded-lg overflow-hidden">
            <div className="gcs-panel-header px-3 py-2 flex items-center gap-2">
              <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200">LINEAR ACCELERATION</span>
            </div>
            <div className="p-3 grid grid-cols-3 gap-3">
              {[
                { label: "ACCEL X", value: latest?.accelerationX, unit: "m/s²", color: "#ff3d57" },
                { label: "ACCEL Y", value: latest?.accelerationY, unit: "m/s²", color: "#00e5ff" },
                { label: "ACCEL Z", value: latest?.accelerationZ, unit: "m/s²", color: "#a78bfa" },
              ].map(a => (
                <div key={a.label} className="rounded-lg bg-white/[0.04] border border-white/5 p-3">
                  <div className="text-[9px] tracking-[0.14em] font-bold text-zinc-400">{a.label}</div>
                  <div className="mono-num text-[16px] font-bold text-white mt-1">
                    {fmtNum(a.value, 3)}
                    <span className="text-[10px] text-zinc-500"> {a.unit}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
