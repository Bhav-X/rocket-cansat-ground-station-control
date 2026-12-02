/**
 * Attitude — artificial horizon, 3D vehicle model and IMU health.
 */
import { useEffect, useRef } from "react";
import {
  Navigation, RotateCcw, ArrowUpDown, Box, Activity, Info, Compass,
} from "lucide-react";
import type { TelemetryPacket } from "@/types/telemetry";
import { Panel, Pill, Readout, Stat, fmtNum, fmtUtc, stateColor } from "../components";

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

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(cx, cy);
      ctx.rotate((-roll * Math.PI) / 180);

      ctx.fillStyle = "#12304f";
      ctx.fillRect(-r - 20, -r - 20 - pitch * 1.6, r * 2 + 40, r + 20 + pitch * 1.6);
      ctx.fillStyle = "#22351a";
      ctx.fillRect(-r - 20, 0, r * 2 + 40, r + 20);
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r - 20, 0);
      ctx.lineTo(r + 20, 0);
      ctx.stroke();
      for (let deg = -30; deg <= 30; deg += 10) {
        if (deg === 0) continue;
        const y = -deg * 1.6;
        const lw = deg % 20 === 0 ? 42 : 26;
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-lw, y);
        ctx.lineTo(lw, y);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.textAlign = "left";
        ctx.fillText(`${deg}°`, lw + 4, y + 3);
      }
      ctx.restore();

      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.4;
      ctx.shadowColor = "rgba(56,189,248,0.5)";
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(cx - 42, cy);
      ctx.lineTo(cx - 15, cy);
      ctx.lineTo(cx - 15, cy + 6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 42, cy);
      ctx.lineTo(cx + 15, cy);
      ctx.lineTo(cx + 15, cy + 6);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = "#38bdf8";
      ctx.fill();

      ctx.strokeStyle = "rgba(56,189,248,0.28)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      for (const angle of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
        const rad = ((angle - 90) * Math.PI) / 180;
        const inner = r - 6;
        const outer = angle % 30 === 0 ? r + 6 : r;
        ctx.strokeStyle = angle === 0 ? "#f43f5e" : "rgba(255,255,255,0.28)";
        ctx.lineWidth = angle === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
        ctx.lineTo(Math.cos(rad) * outer, Math.sin(rad) * outer);
        ctx.stroke();
      }
      const rollRad = ((roll - 90) * Math.PI) / 180;
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.moveTo(Math.cos(rollRad) * (r - 11), Math.sin(rollRad) * (r - 11));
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

  return <canvas ref={canvasRef} className="h-full w-full" />;
}

/** CSS-3D CanSat body — cheap enough for continuous telemetry updates. */
function CanSatModel({ roll, pitch, yaw, active }: { roll: number; pitch: number; yaw: number; active: boolean }) {
  // A true 3D body: a ring of shaded panels plus elliptical caps. A single flat
  // plane degenerates into a line at 90° of yaw, which is what made the old
  // model disappear for most headings.
  const bodyH = 116;
  const radius = 32;
  const faces = 18;
  const faceW = 2 * radius * Math.tan(Math.PI / faces) + 0.5;

  return (
    <div
      className="relative flex items-center justify-center"
      style={{ height: 218, perspective: "760px" }}
      aria-label="3D vehicle orientation"
    >
      <div className="absolute inset-0 gcs-grid-bg opacity-30" />
      {active && (
        <div className="pointer-events-none absolute h-24 w-24 rounded-full bg-sky-400/10 blur-2xl" />
      )}
      {/* The 3D group is centred on the origin, so offset it by half the body
          height to keep the hull in the middle of the panel at every angle. */}
      <div style={{ position: "relative", width: 0, height: 0, marginTop: 58 }}>
      <div
        className="relative transition-transform duration-150 ease-out"
        style={{
          transform: `rotateX(${-pitch}deg) rotateZ(${-roll}deg) rotateY(${yaw}deg)`,
          transformStyle: "preserve-3d",
          width: 0,
          height: 0,
        }}
      >
        {/* faceted hull */}
        {Array.from({ length: faces }).map((_, i) => {
          const angle = (360 / faces) * i;
          const rad = (angle * Math.PI) / 180;
          const light = 0.32 + 0.68 * Math.max(0, Math.cos(rad - 0.9));
          const r = Math.round(34 + 96 * light);
          const g = Math.round(62 + 108 * light);
          const b = Math.round(84 + 116 * light);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: -faceW / 2,
                top: -bodyH / 2,
                width: faceW,
                height: bodyH,
                transform: `rotateY(${angle}deg) translateZ(${radius}px)`,
                background: `linear-gradient(90deg, rgb(${Math.round(r * 0.82)},${Math.round(g * 0.82)},${Math.round(b * 0.82)}) 0%, rgb(${r},${g},${b}) 48%, rgb(${Math.round(r * 0.74)},${Math.round(g * 0.74)},${Math.round(b * 0.78)}) 100%)`,
                boxShadow: "inset 0 0 6px rgba(0,0,0,0.35)",
              }}
            >
              {i % 3 === 0 && (
                <>
                  <div className="absolute inset-x-0 top-[22%] h-px bg-white/15" />
                  <div className="absolute inset-x-0 top-[26%] h-[3px] bg-sky-200/10" />
                  <div className="absolute inset-x-0 bottom-[20%] h-px bg-black/30" />
                </>
              )}
            </div>
          );
        })}

        {/* upper cap */}
        <div
          style={{
            position: "absolute",
            left: -radius,
            top: -radius - bodyH / 2,
            width: radius * 2,
            height: radius * 2,
            borderRadius: "50%",
            transform: "rotateX(90deg)",
            background: "radial-gradient(circle at 38% 32%, #d6ebf6, #6e93a9 62%, #2d4a5e)",
            border: "1px solid rgba(190,225,240,0.35)",
            boxShadow: "0 0 14px rgba(56,189,248,0.18)",
          }}
        />
        {/* lower cap */}
        <div
          style={{
            position: "absolute",
            left: -radius,
            top: -radius + bodyH / 2,
            width: radius * 2,
            height: radius * 2,
            borderRadius: "50%",
            transform: "rotateX(90deg)",
            background: "radial-gradient(circle at 42% 38%, #35586c, #1b3345 60%, #0b1a27)",
            border: "1px solid rgba(120,160,180,0.3)",
          }}
        />

        {/* antenna, aligned with the body axis */}
        <div
          style={{
            position: "absolute",
            left: -0.75,
            top: -bodyH / 2 - 34,
            width: 1.5,
            height: 34,
            background: "linear-gradient(180deg, rgba(203,213,225,0.35), rgba(148,163,184,0.9))",
            transform: "rotateY(0deg)",
          }}
        />
        <div
          className={active ? "animate-pulse" : ""}
          style={{
            position: "absolute",
            left: -3,
            top: -bodyH / 2 - 40,
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: active ? "#34d399" : "#64748b",
            boxShadow: active ? "0 0 10px rgba(52,211,153,0.9)" : "none",
          }}
        />
      </div>
      </div>

      {/* axis reference */}
      <div className="pointer-events-none absolute bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-3 text-[8px] font-bold tracking-widest text-slate-500">
        <span className="text-rose-300">R {roll.toFixed(0)}°</span>
        <span className="text-sky-300">P {pitch.toFixed(0)}°</span>
        <span className="text-emerald-300">Y {yaw.toFixed(0)}°</span>
      </div>
    </div>
  );
}

export default function AttitudeTab({ latest, stale }: Props) {
  const roll = latest?.roll ?? 0;
  const pitch = latest?.pitch ?? 0;
  const yaw = latest?.yaw ?? 0;
  const imuPresent = !!latest && (latest.gyroX !== 0 || latest.gyroY !== 0 || latest.gyroZ !== 0 || latest.accelerationX !== 0);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={stale ? "warn" : imuPresent ? "ok" : "neutral"} dot>
          {stale ? "IMU STALE" : imuPresent ? "IMU ONLINE" : "NO IMU DATA"}
        </Pill>
        <Pill tone="info">{latest?.state ?? "STANDBY"}</Pill>
        <span className="text-[10px] tracking-widest text-slate-500">
          {latest ? `ATTITUDE @ T+${latest.missionTime.toFixed(1)}s${latest.timestamp ? ` · ${fmtUtc(latest.timestamp)} UTC` : " · NO UTC IN LOG"}` : "AWAITING TELEMETRY"}
        </span>
        <span className="ml-auto flex items-center gap-1 text-[9px] tracking-widest" style={{ color: stateColor(latest?.state) }}>
          <Compass className="h-3 w-3" /> {imuPresent ? "3-AXIS REFERENCE" : "SOURCE DOES NOT REPORT ATTITUDE"}
        </span>
      </div>

      <div className="grid grid-cols-12 gap-2.5">
        <Panel className="col-span-12 lg:col-span-5" title="Artificial Horizon" icon={Navigation} dense
          right={<Pill tone={stale ? "warn" : "ok"}>{stale ? "STALE" : "LIVE"}</Pill>}>
          <div className="mx-auto aspect-square max-h-[330px] p-3">
            <AttitudeCanvas roll={roll} pitch={pitch} />
          </div>
          <div className="grid grid-cols-3 gap-2 border-t border-white/[0.06] px-3 py-2 text-center">
            {[
              { label: "ROLL", value: roll },
              { label: "PITCH", value: pitch },
              { label: "YAW", value: yaw },
            ].map((axis) => (
              <div key={axis.label}>
                <div className="text-[8px] font-semibold tracking-[0.14em] text-slate-500">{axis.label}</div>
                <div className="mono-num text-[18px] font-bold text-white">
                  {axis.value > 0 ? "+" : ""}{fmtNum(axis.value, 1)}<span className="text-[10px] text-slate-500">°</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <div className="col-span-12 lg:col-span-4 space-y-2.5">
          <Panel title="Vehicle Orientation · 3D" icon={Box} dense
            right={<Pill tone={imuPresent ? "info" : "neutral"}>{imuPresent ? "ATTITUDE DRIVEN" : "LEVEL"}</Pill>}>
            <div className="px-2 pb-2 pt-1">
              <CanSatModel roll={roll} pitch={pitch} yaw={yaw} active={imuPresent && !stale} />
              <p className="px-2 text-[9px] leading-4 text-slate-600">
                Model rendered from the roll / pitch / yaw in the current packet. It follows recorded playback exactly like live telemetry.
              </p>
            </div>
          </Panel>
        </div>

        <div className="col-span-12 lg:col-span-3 space-y-2.5">
          <Panel title="Attitude Rates" icon={RotateCcw} dense>
            <div className="grid grid-cols-3 gap-2 p-2.5">
              {[
                { label: "GYRO X", value: latest?.gyroX, color: "#f43f5e" },
                { label: "GYRO Y", value: latest?.gyroY, color: "#38bdf8" },
                { label: "GYRO Z", value: latest?.gyroZ, color: "#34d399" },
              ].map((g) => (
                <div key={g.label} className="rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
                  <div className="text-[8px] font-bold tracking-[0.12em] text-slate-500">{g.label}</div>
                  <div className="mono-num text-[14px] font-bold text-white">{fmtNum(g.value, 1)}</div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, (Math.abs(g.value ?? 0) / 60) * 100)}%`, background: g.color }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-white/[0.06] px-2.5 py-2">
              <div className="text-[9px] font-bold tracking-[0.14em] text-slate-500">LINEAR ACCELERATION</div>
              <div className="mt-1 space-y-0.5">
                {[
                  { k: "AX", v: latest?.accelerationX, c: "text-rose-300" },
                  { k: "AY", v: latest?.accelerationY, c: "text-sky-300" },
                  { k: "AZ", v: latest?.accelerationZ, c: "text-emerald-300" },
                ].map((a) => (
                  <div key={a.k} className="flex justify-between mono-num text-[11px]">
                    <span className="text-slate-500">{a.k}</span>
                    <span className={a.c}>{fmtNum(a.v, 3)} <span className="text-[9px] text-slate-600">m/s²</span></span>
                  </div>
                ))}
              </div>
            </div>
          </Panel>

          <Panel title="IMU Health" icon={Activity} dense>
            <div className="p-2.5">
              <Readout
                rows={[
                  { k: "Gyroscope", v: imuPresent ? "REPORTING" : "ABSENT", tone: imuPresent ? "text-emerald-300" : "text-slate-500" },
                  { k: "Accelerometer", v: latest && latest.accelerationZ !== 0 ? "REPORTING" : "ABSENT", tone: latest && latest.accelerationZ !== 0 ? "text-emerald-300" : "text-slate-500" },
                  { k: "Sample age", v: latest?.timestamp ? `${Math.max(0, (Date.now() - latest.timestamp) / 1000).toFixed(1)} s` : "—" },
                  { k: "Data source", v: latest?.dataSource ?? "—", tone: latest?.dataSource === "LIVE" ? "text-emerald-300" : latest?.dataSource === "RECORDED" ? "text-violet-300" : "text-amber-300" },
                ]}
              />
              {!imuPresent && (
                <div className="mt-2 flex items-start gap-1.5 rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
                  <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
                  <span className="text-[9px] leading-3 text-slate-500">
                    This payload does not publish IMU channels. The horizon and model stay level instead of inventing motion.
                  </span>
                </div>
              )}
            </div>
          </Panel>
        </div>
      </div>

      <Panel title="Orientation Detail" icon={ArrowUpDown} dense>
        <div className="grid grid-cols-2 gap-2 p-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Roll" value={fmtNum(roll, 1)} unit="°" size="md" tone={Math.abs(roll) > 45 ? "warn" : "default"} />
          <Stat label="Pitch" value={fmtNum(pitch, 1)} unit="°" size="md" tone={Math.abs(pitch) > 45 ? "warn" : "default"} />
          <Stat label="Yaw" value={fmtNum(yaw, 1)} unit="°" size="md" />
          <Stat label="Gyro X" value={fmtNum(latest?.gyroX, 1)} unit="°/s" size="md" tone="muted" />
          <Stat label="Gyro Y" value={fmtNum(latest?.gyroY, 1)} unit="°/s" size="md" tone="muted" />
          <Stat label="Gyro Z" value={fmtNum(latest?.gyroZ, 1)} unit="°/s" size="md" tone="muted" />
        </div>
      </Panel>
    </div>
  );
}
