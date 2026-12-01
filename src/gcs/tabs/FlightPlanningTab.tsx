/**
 * Flight Planning Tab — Full-page flight plan editor.
 * Vehicle, parachute, launch, environment, mission.
 * Edits are local draft until Save; Save pushes to engine + persists.
 */
import { useEffect, useState } from "react";
import {
  Rocket, Cpu, MapPinned, Wind, ClipboardList,
  Save, RotateCcw, ShieldCheck, AlertTriangle, Gauge,
} from "lucide-react";
import type { FlightPlan } from "@/types/telemetry";
import { DEFAULT_FLIGHT_PLAN } from "../flightPlan";

interface Props {
  flightPlan: FlightPlan;
  setFlightPlan: (fp: FlightPlan) => void;
  isSim: boolean;
}

type Section = "vehicle" | "parachute" | "launch" | "environment" | "mission";

function Field({
  label, value, onChange, unit, hint, step = "any",
}: {
  label: string; value: number; onChange: (v: number) => void;
  unit?: string; hint?: string; step?: string;
}) {
  return (
    <label className="block">
      <span className="text-[10px] tracking-widest font-semibold text-zinc-500">{label}</span>
      {unit && <span className="text-[10px] tracking-widest text-zinc-600 ml-1">({unit})</span>}
      <input
        type="number"
        value={Number.isFinite(value) ? value : 0}
        onChange={e => onChange(parseFloat(e.target.value) || 0)}
        step={step}
        className="mt-1 w-full bg-[#060d1e] border border-white/10 rounded-md px-3 py-2 mono-num text-[12px] text-white focus:border-cyan-400/40 focus:outline-none"
      />
      {hint && <span className="text-[9px] text-zinc-600 mt-0.5 block leading-tight">{hint}</span>}
    </label>
  );
}

function TextField({
  label, value, onChange, placeholder,
}: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="text-[10px] tracking-widest font-semibold text-zinc-500">{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
        className="mt-1 w-full bg-[#060d1e] border border-white/10 rounded-md px-3 py-2 mono-num text-[12px] text-white focus:border-cyan-400/40 focus:outline-none placeholder:text-zinc-600"
      />
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between bg-white/[0.04] border border-white/10 rounded-md px-3 py-2.5">
      <span className="text-[11px] tracking-widest font-bold text-zinc-300">{label}</span>
      <button
        onClick={() => onChange(!value)}
        className={`relative w-11 h-6 rounded-full transition ${value ? "bg-cyan-500" : "bg-zinc-700"}`}
        type="button"
      >
        <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition" style={{ left: value ? "22px" : "2px" }} />
      </button>
    </div>
  );
}

const SECTION_TABS: Array<{ id: Section; label: string; icon: typeof Cpu }> = [
  { id: "vehicle", label: "Vehicle", icon: Cpu },
  { id: "parachute", label: "Parachute", icon: Rocket },
  { id: "launch", label: "Launch", icon: MapPinned },
  { id: "environment", label: "Environment", icon: Wind },
  { id: "mission", label: "Mission", icon: ClipboardList },
];

export default function FlightPlanningTab({ flightPlan, setFlightPlan, isSim }: Props) {
  const [draft, setDraft] = useState<FlightPlan>(flightPlan);
  const [active, setActive] = useState<Section>("vehicle");
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(flightPlan);
    setDirty(false);
  }, [flightPlan]);

  const mutate = (section: keyof FlightPlan, field: string, value: unknown) => {
    setDraft(prev => ({
      ...prev,
      [section]: { ...(prev[section] as unknown as Record<string, unknown>), [field]: value },
    }));
    setDirty(true);
    setSaved(false);
  };

  const handleSave = () => {
    const next: FlightPlan = { ...draft, id: draft.id || Date.now().toString(), createdAt: Date.now() };
    setFlightPlan(next);
    setDirty(false);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  const handleReset = () => {
    setDraft({ ...DEFAULT_FLIGHT_PLAN, id: flightPlan.id, name: draft.name });
    setDirty(true);
  };

  const handleResetName = () => {
    setDraft({ ...DEFAULT_FLIGHT_PLAN });
    setDirty(true);
  };

  // Derived quick stats
  const ballisticCoeff = draft.vehicle.mass / (draft.vehicle.dragCoefficient * draft.vehicle.frontalArea);
  const chuteArea = Math.PI * (draft.parachute.diameter / 2) ** 2;

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="gcs-panel rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shrink-0">
            <Rocket className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] tracking-[0.16em] font-bold text-cyan-200">FLIGHT PLAN</div>
            <div className="text-[13px] font-bold text-white truncate">{draft.name}</div>
            <div className="text-[10px] mono-num text-zinc-500">
              {new Date(draft.createdAt).toLocaleString()} • ID {draft.id.slice(0, 8)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-[9px] tracking-widest font-bold px-2 py-1 rounded border ${isSim ? "bg-amber-500/10 border-amber-500/20 text-amber-300" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"}`}>
            {isSim ? "SIM — EDITS AFFECT NEXT RUN" : "LIVE — EDITS AFFECT PREDICTION"}
          </span>
          {dirty && <span className="text-[10px] tracking-widest font-bold text-amber-300 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> UNSAVED</span>}
          {saved && <span className="text-[10px] tracking-widest font-bold text-emerald-300 flex items-center gap-1"><ShieldCheck className="w-3 h-3" /> SAVED</span>}
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {SECTION_TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActive(tab.id)}
            className={`px-3 py-2 rounded-md text-[10px] font-bold tracking-widest flex items-center gap-1.5 whitespace-nowrap border transition ${active === tab.id ? "bg-cyan-500 text-[#031018] border-cyan-400" : "bg-white/[0.04] border-white/10 text-zinc-400 hover:text-white hover:bg-white/[0.08]"}`}
          >
            <tab.icon className="w-3 h-3" /> {tab.label.toUpperCase()}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1.5 pl-2">
          <button onClick={handleResetName} className="h-8 px-3 rounded bg-white/5 border border-white/10 text-[10px] tracking-widest font-bold text-zinc-400 hover:bg-white/10 flex items-center gap-1">
            <RotateCcw className="w-3 h-3" /> DEFAULT
          </button>
          <button
            onClick={handleSave}
            className={`h-8 px-4 rounded text-[11px] font-bold tracking-widest flex items-center gap-1.5 transition ${dirty ? "bg-cyan-500 text-[#031018] hover:bg-cyan-400" : "bg-zinc-800 text-zinc-500 border border-white/10"}`}
          >
            <Save className="w-3.5 h-3.5" /> SAVE PLAN
          </button>
        </div>
      </div>

      {/* Content card */}
      <div className="gcs-panel rounded-lg overflow-hidden">
        <div className="gcs-panel-header px-4 py-2.5 flex items-center justify-between">
          <span className="text-[10px] tracking-[0.14em] font-bold text-cyan-200 flex items-center gap-2">
            {(() => { const I = SECTION_TABS.find(s => s.id === active)?.icon ?? Cpu; return <I className="w-3.5 h-3.5" />; })()}
            {active.toUpperCase()} PARAMETERS
          </span>
          <span className="text-[10px] mono-num text-zinc-500">
            {active === "vehicle" && `β = ${ballisticCoeff.toFixed(1)} kg/m²`}
            {active === "parachute" && `A = ${chuteArea.toFixed(3)} m²`}
            {active === "launch" && `${draft.launch.latitude.toFixed(4)}°, ${draft.launch.longitude.toFixed(4)}°`}
            {active === "environment" && `${draft.environment.windSpeed} m/s @ ${draft.environment.windDirection}°`}
            {active === "mission" && `${draft.mission.expectedDuration}s`}
          </span>
        </div>

        <div className="p-4">
          {active === "vehicle" && (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="col-span-2 lg:col-span-3">
                <TextField label="PLAN NAME" value={draft.name} onChange={v => { setDraft({ ...draft, name: v }); setDirty(true); }} placeholder="CanSat Flight Plan" />
              </div>
              <Field label="MASS" value={draft.vehicle.mass} onChange={v => mutate("vehicle", "mass", v)} unit="kg" hint="Total vehicle mass" />
              <Field label="DIAMETER" value={draft.vehicle.diameter} onChange={v => mutate("vehicle", "diameter", v)} unit="m" />
              <Field label="LENGTH" value={draft.vehicle.length} onChange={v => mutate("vehicle", "length", v)} unit="m" />
              <Field label="DRAG COEFFICIENT" value={draft.vehicle.dragCoefficient} onChange={v => mutate("vehicle", "dragCoefficient", v)} hint="Cd 0.3–0.5 typical" />
              <Field label="FRONTAL AREA" value={draft.vehicle.frontalArea} onChange={v => mutate("vehicle", "frontalArea", v)} unit="m²" hint="π·(d/2)²" />
              <Field label="CG POSITION" value={draft.vehicle.centerOfGravity} onChange={v => mutate("vehicle", "centerOfGravity", v)} unit="m from nose" />
              <div className="col-span-2 lg:col-span-3 pt-2 grid grid-cols-3 gap-2">
                {[
                  { k: "Mass", v: `${draft.vehicle.mass.toFixed(3)} kg` },
                  { k: "β coeff", v: `${ballisticCoeff.toFixed(1)} kg/m²` },
                  { k: "Cd·A", v: `${(draft.vehicle.dragCoefficient * draft.vehicle.frontalArea).toFixed(4)} m²` },
                ].map(s => (
                  <div key={s.k} className="rounded bg-white/[0.04] border border-white/5 px-3 py-2 text-center">
                    <div className="text-[9px] tracking-widest font-semibold text-zinc-500">{s.k}</div>
                    <div className="mono-num text-[11px] font-bold text-white">{s.v}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {active === "parachute" && (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="col-span-2 lg:col-span-3">
                <Toggle label="PARACHUTE ENABLED" value={draft.parachute.enabled} onChange={v => mutate("parachute", "enabled", v)} />
              </div>
              <Field label="DIAMETER" value={draft.parachute.diameter} onChange={v => mutate("parachute", "diameter", v)} unit="m" />
              <Field label="DRAG COEFF (CD)" value={draft.parachute.dragCoefficient} onChange={v => mutate("parachute", "dragCoefficient", v)} hint="1.2–1.5 typical" />
              <Field label="DEPLOYMENT ALTITUDE" value={draft.parachute.deploymentAltitude} onChange={v => mutate("parachute", "deploymentAltitude", v)} unit="m AGL" />
              <Field label="DEPLOYMENT DELAY" value={draft.parachute.deploymentDelay} onChange={v => mutate("parachute", "deploymentDelay", v)} unit="s after apogee" />
              <div className="col-span-2 lg:col-span-1 flex flex-col justify-end">
                <div className="rounded bg-sky-500/10 border border-sky-500/20 px-3 py-2.5">
                  <div className="text-[9px] tracking-widest font-bold text-sky-300 flex items-center gap-1"><Gauge className="w-3 h-3" /> CANOPY AREA</div>
                  <div className="mono-num text-[13px] font-bold text-white mt-0.5">{chuteArea.toFixed(3)} m²</div>
                  <div className="text-[10px] text-sky-200/60">Terminal ≈ {draft.parachute.enabled ? "5–7 m/s" : "—"}</div>
                </div>
              </div>
              <div className="col-span-2 lg:col-span-3 text-[10px] leading-relaxed text-zinc-500 bg-white/[0.03] border border-white/5 rounded-md px-3 py-2">
                Parachute deploys at <span className="text-zinc-300 font-semibold">apogee + delay</span> or below deployment altitude. Drag scales canopy area × Cd. Disable for ballistic trajectory.
              </div>
            </div>
          )}

          {active === "launch" && (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <Field label="LATITUDE" value={draft.launch.latitude} onChange={v => mutate("launch", "latitude", v)} unit="°" hint="Launch site" />
              <Field label="LONGITUDE" value={draft.launch.longitude} onChange={v => mutate("launch", "longitude", v)} unit="°" />
              <Field label="LAUNCH ALTITUDE" value={draft.launch.altitude} onChange={v => mutate("launch", "altitude", v)} unit="m MSL" />
              <Field label="LAUNCH ANGLE" value={draft.launch.launchAngle} onChange={v => mutate("launch", "launchAngle", v)} unit="° from horiz." hint="90 = vertical" />
              <Field label="INITIAL VELOCITY" value={draft.launch.initialVelocity} onChange={v => mutate("launch", "initialVelocity", v)} unit="m/s" hint="0 = dropped" />
              <div className="col-span-2 lg:col-span-1 flex flex-col justify-end">
                <div className="rounded bg-white/[0.04] border border-white/5 px-3 py-2.5">
                  <div className="text-[9px] tracking-widest font-bold text-zinc-400">GROUND RANGE</div>
                  <div className="mono-num text-[11px] text-white mt-1">{draft.launch.latitude.toFixed(4)}°, {draft.launch.longitude.toFixed(4)}°</div>
                  <div className="text-[10px] text-zinc-500">{draft.launch.altitude.toFixed(1)} m MSL</div>
                </div>
              </div>
            </div>
          )}

          {active === "environment" && (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <Field label="WIND SPEED" value={draft.environment.windSpeed} onChange={v => mutate("environment", "windSpeed", v)} unit="m/s" />
              <Field label="WIND DIRECTION" value={draft.environment.windDirection} onChange={v => mutate("environment", "windDirection", v)} unit="° from north" />
              <Field label="GROUND TEMPERATURE" value={draft.environment.temperature} onChange={v => mutate("environment", "temperature", v)} unit="°C" />
              <Field label="GROUND PRESSURE" value={draft.environment.pressure} onChange={v => mutate("environment", "pressure", v)} unit="kPa" />
              <Field label="AIR DENSITY" value={draft.environment.airDensity} onChange={v => mutate("environment", "airDensity", v)} unit="kg/m³" hint="ISA ~1.225 at SL" />
              <div className="col-span-2 lg:col-span-1 rounded bg-white/[0.04] border border-white/5 p-3 flex flex-col justify-center">
                <div className="text-[9px] tracking-widest font-bold text-zinc-400 flex items-center gap-1"><Wind className="w-3 h-3" /> WIND VECTOR</div>
                <div className="mt-2 flex items-center gap-2">
                  <div className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center bg-[#060d1e]">
                    <span className="text-cyan-300 text-[10px] mono-num font-bold" style={{ transform: `rotate(${draft.environment.windDirection}deg)` }}>↑</span>
                  </div>
                  <div>
                    <div className="mono-num text-[12px] font-bold text-white">{draft.environment.windSpeed.toFixed(1)} m/s</div>
                    <div className="text-[10px] text-zinc-500">{draft.environment.windDirection.toFixed(0)}°</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {active === "mission" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="EXPECTED DURATION" value={draft.mission.expectedDuration} onChange={v => mutate("mission", "expectedDuration", v)} unit="seconds" />
              <TextField label="LANDING ASSUMPTIONS" value={draft.mission.landingAssumptions} onChange={v => mutate("mission", "landingAssumptions", v)} placeholder="Flat terrain, no shear above 200m" />
              <div className="col-span-2 rounded bg-white/[0.03] border border-white/5 p-3">
                <div className="text-[10px] tracking-widest font-bold text-zinc-400">FLIGHT PHASES</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {draft.mission.flightPhases.map(phase => (
                    <span key={phase} className="text-[10px] tracking-widest font-bold px-2 py-1 rounded border bg-cyan-500/10 border-cyan-500/20 text-cyan-300">
                      {phase}
                    </span>
                  ))}
                </div>
                <div className="text-[10px] tracking-widest font-bold text-zinc-400 mt-3">DEPLOYMENT EVENTS</div>
                <ul className="mt-1 space-y-1">
                  {draft.mission.deploymentEvents.map((e, i) => (
                    <li key={i} className="text-[11px] text-zinc-300 flex gap-2"><span className="text-cyan-400">•</span> {e}</li>
                  ))}
                </ul>
              </div>
              <div className="col-span-2 flex gap-2">
                <button onClick={handleReset} className="h-8 px-3 rounded bg-white/5 border border-white/10 text-[10px] tracking-widest font-bold text-zinc-400 hover:bg-white/10">
                  RESET SECTION TO DEFAULT
                </button>
                <span className="text-[10px] text-zinc-600 self-center">Prediction regenerates automatically on Save.</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions mobile */}
        <div className="px-4 py-3 border-t border-white/5 bg-[#060d1e]/50 flex items-center justify-between lg:hidden">
          <span className="text-[10px] text-zinc-500">{dirty ? "Unsaved changes" : saved ? "Saved" : "No changes"}</span>
          <button onClick={handleSave} className={`h-8 px-4 rounded text-[11px] font-bold tracking-widest flex items-center gap-1.5 ${dirty ? "bg-cyan-500 text-[#031018]" : "bg-zinc-800 text-zinc-500"}`}>
            <Save className="w-3.5 h-3.5" /> SAVE
          </button>
        </div>
      </div>

      {/* Help */}
      <div className="gcs-panel rounded-lg px-4 py-3 flex gap-3">
        <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
        <div className="text-[11px] leading-relaxed text-zinc-400">
          Flight plan drives the <span className="text-zinc-200 font-semibold">deterministic physics model</span>. Simulation telemetry and pre-flight prediction both derive from these parameters. In <span className="text-amber-300 font-semibold">SIM</span> mode the plan seeds the synthetic stream; in <span className="text-emerald-300 font-semibold">LIVE</span> it seeds fallback prediction and adaptive correction.
        </div>
      </div>
    </div>
  );
}
