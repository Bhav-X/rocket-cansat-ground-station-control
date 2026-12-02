/** Small presentation-only primitives (kept separate to avoid panel chrome). */
import { Meter as BaseMeter, PhaseTimeline as BasePhaseTimeline, Pill as BasePill, Sparkline as BaseSparkline } from "./components";
import type { MissionState, PhaseSegment } from "@/types/telemetry";
import { STATE_COLORS } from "@/types/telemetry";

export { BaseMeter as Meter, BaseSparkline as Sparkline };

export function PhaseTimeline(props: { segments: PhaseSegment[]; currentTime?: number; total: number; compact?: boolean }) {
  return <BasePhaseTimeline {...props} />;
}

export function Pill({ children, tone, dot }: { children: React.ReactNode; tone?: "neutral" | "ok" | "warn" | "crit" | "info" | "record"; dot?: boolean }) {
  return <BasePill tone={tone} dot={dot}>{children}</BasePill>;
}

export function StateBadge({ state }: { state: MissionState | string }) {
  const color = STATE_COLORS[state] ?? "#94a3b8";
  return (
    <span className="rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-[0.16em]" style={{ color, borderColor: `${color}55`, background: `${color}18` }}>
      {String(state).replace("_", " ")}
    </span>
  );
}
