/**
 * Flight Plan Dialog — Create, edit, save, load flight plans.
 * Vehicle, launch, environment, mission, and parachute parameters.
 */
import { useState } from "react";
import { X, Save, RotateCcw, Rocket, Wind, Target, Cpu } from "lucide-react";
import type { FlightPlan } from "@/types/telemetry";
import { DEFAULT_FLIGHT_PLAN } from "./flightPlan";

interface Props {
  open: boolean;
  onClose: () => void;
  flightPlan: FlightPlan;
  onSave: (fp: FlightPlan) => void;
}

type Tab = "vehicle" | "launch" | "environment" | "mission";

function Field({ label, value, onChange, unit, hint }: {
  label: string; value: number | string; onChange: (v: number | string) => void;
  unit?: string; hint?: string;
}) {
  return (
    <label className="block">
      <span className="text-[10px] tracking-widest font-semibold text-zinc-500">{label}</span>
      {unit && <span className="text-[10px] tracking-widest text-zinc-600 ml-1">({unit})</span>}
      <input
        type="number"
        value={value}
        onChange={e => onChange(parseFloat(e.target.value) || 0)}
        className="mt-1 w-full bg-[#060d1e] border border-white/10 rounded-md px-3 py-2 mono-num text-[12px] text-white focus:border-cyan-400/40 focus:outline-none"
        step="any"
      />
      {hint && <span className="text-[9px] text-zinc-600 mt-0.5 block">{hint}</span>}
    </label>
  );
}

function TextField({ label, value, onChange, hint }: {
  label: string; value: string; onChange: (v: string) => void; hint?: string;
}) {
  return (
    <label className="block">
      <span className="text-[10px] tracking-widest font-semibold text-zinc-500">{label}</span>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        className="mt-1 w-full bg-[#060d1e] border border-white/10 rounded-md px-3 py-2 mono-num text-[12px] text-white focus:border-cyan-400/40 focus:outline-none"
      />
      {hint && <span className="text-[9px] text-zinc-600 mt-0.5 block">{hint}</span>}
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between bg-white/[0.04] border border-white/10 rounded-md px-3 py-2.5">
      <span className="text-[11px] tracking-widest font-bold text-zinc-300">{label}</span>
      <button onClick={() => onChange(!value)} className={`relative w-11 h-6 rounded-full transition ${value ? "bg-cyan-500" : "bg-zinc-700"}`}>
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition`} style={{ left: value ? "22px" : "2px" }} />
      </button>
    </div>
  );
}

export default function FlightPlanDialog({ open, onClose, flightPlan, onSave }: Props) {
  const [plan, setPlan] = useState<FlightPlan>({ ...flightPlan });
  const [activeTab, setActiveTab] = useState<Tab>("vehicle");

  const update = (section: keyof FlightPlan, field: string, value: any) => {
    setPlan(prev => ({
      ...prev,
      [section]: { ...(prev[section] as any), [field]: value },
    }));
  };

  const handleSave = () => {
    onSave({ ...plan, id: plan.id || Date.now().toString(), createdAt: Date.now() });
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-[680px] max-w-[92vw] max-h-[85vh] bg-[#0a1430] border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Rocket className="w-4 h-4 text-cyan-400" />
            <span className="text-[12px] tracking-[0.16em] font-bold text-white">FLIGHT PLAN</span>
            <span className="text-[10px] mono-num text-zinc-500 ml-2">{plan.name}</span>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-md bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10">
            <X className="w-3.5 h-3.5 text-zinc-400" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 py-2 flex items-center gap-1 border-b border-white/10 bg-white/[0.02] shrink-0">
          {([
            { id: "vehicle" as Tab, label: "Vehicle", icon: Cpu },
            { id: "launch" as Tab, label: "Launch", icon: Target },
            { id: "environment" as Tab, label: "Environment", icon: Wind },
            { id: "mission" as Tab, label: "Mission", icon: Rocket },
          ] as const).map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded text-[10px] font-bold tracking-widest flex items-center gap-1.5 transition ${activeTab === tab.id ? "bg-cyan-500 text-[#031018]" : "text-zinc-400 hover:text-white hover:bg-white/5"}`}
            >
              <tab.icon className="w-3 h-3" /> {tab.label.toUpperCase()}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-5 space-y-3">
          {activeTab === "vehicle" && (
            <div className="grid grid-cols-2 gap-3">
              <TextField label="NAME" value={plan.name} onChange={v => setPlan({ ...plan, name: v })} hint="Mission/plan identifier" />
              <Field label="MASS" value={plan.vehicle.mass} onChange={v => update("vehicle", "mass", v)} unit="kg" hint="Total vehicle mass" />
              <Field label="DIAMETER" value={plan.vehicle.diameter} onChange={v => update("vehicle", "diameter", v)} unit="m" />
              <Field label="LENGTH" value={plan.vehicle.length} onChange={v => update("vehicle", "length", v)} unit="m" />
              <Field label="DRAG COEFFICIENT" value={plan.vehicle.dragCoefficient} onChange={v => update("vehicle", "dragCoefficient", v)} hint="Cd (typical: 0.3–0.5)" />
              <Field label="FRONTAL AREA" value={plan.vehicle.frontalArea} onChange={v => update("vehicle", "frontalArea", v)} unit="m²" hint="Cross-section area" />
              <Field label="CG POSITION" value={plan.vehicle.centerOfGravity} onChange={v => update("vehicle", "centerOfGravity", v)} unit="m from nose" />
              <div className="col-span-2 pt-2">
                <Toggle label="PARACHUTE ENABLED" value={plan.parachute.enabled} onChange={v => update("parachute", "enabled", v)} />
              </div>
              {plan.parachute.enabled && (
                <>
                  <Field label="PARACHUTE DIAMETER" value={plan.parachute.diameter} onChange={v => update("parachute", "diameter", v)} unit="m" />
                  <Field label="PARACHUTE CD" value={plan.parachute.dragCoefficient} onChange={v => update("parachute", "dragCoefficient", v)} />
                  <Field label="DEPLOYMENT ALTITUDE" value={plan.parachute.deploymentAltitude} onChange={v => update("parachute", "deploymentAltitude", v)} unit="m AGL" />
                  <Field label="DEPLOYMENT DELAY" value={plan.parachute.deploymentDelay} onChange={v => update("parachute", "deploymentDelay", v)} unit="s after apogee" />
                </>
              )}
            </div>
          )}

          {activeTab === "launch" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="LATITUDE" value={plan.launch.latitude} onChange={v => update("launch", "latitude", v)} unit="°" hint="Launch site latitude" />
              <Field label="LONGITUDE" value={plan.launch.longitude} onChange={v => update("launch", "longitude", v)} unit="°" hint="Launch site longitude" />
              <Field label="LAUNCH ALTITUDE" value={plan.launch.altitude} onChange={v => update("launch", "altitude", v)} unit="m MSL" />
              <Field label="LAUNCH ANGLE" value={plan.launch.launchAngle} onChange={v => update("launch", "launchAngle", v)} unit="° from horizontal" hint="90 = vertical" />
              <Field label="INITIAL VELOCITY" value={plan.launch.initialVelocity} onChange={v => update("launch", "initialVelocity", v)} unit="m/s" hint="0 = dropped, >0 = launched" />
            </div>
          )}

          {activeTab === "environment" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="WIND SPEED" value={plan.environment.windSpeed} onChange={v => update("environment", "windSpeed", v)} unit="m/s" />
              <Field label="WIND DIRECTION" value={plan.environment.windDirection} onChange={v => update("environment", "windDirection", v)} unit="° from north" />
              <Field label="GROUND TEMPERATURE" value={plan.environment.temperature} onChange={v => update("environment", "temperature", v)} unit="°C" />
              <Field label="GROUND PRESSURE" value={plan.environment.pressure} onChange={v => update("environment", "pressure", v)} unit="kPa" />
              <Field label="AIR DENSITY" value={plan.environment.airDensity} onChange={v => update("environment", "airDensity", v)} unit="kg/m³" hint="ISA: ~1.225 at sea level" />
            </div>
          )}

          {activeTab === "mission" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="EXPECTED DURATION" value={plan.mission.expectedDuration} onChange={v => update("mission", "expectedDuration", v)} unit="seconds" />
              <TextField label="LANDING ASSUMPTIONS" value={plan.mission.landingAssumptions} onChange={v => update("mission", "landingAssumptions", v)} />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/10 bg-[#060d1e] flex items-center justify-between shrink-0">
          <button onClick={() => setPlan({ ...DEFAULT_FLIGHT_PLAN })} className="h-8 px-3 rounded bg-white/5 border border-white/10 text-[10px] tracking-widest font-bold text-zinc-400 hover:bg-white/10 flex items-center gap-1">
            <RotateCcw className="w-3 h-3" /> RESET TO DEFAULT
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="h-8 px-4 rounded border border-white/10 text-[11px] tracking-widest font-bold text-zinc-400 hover:bg-white/5">
              CANCEL
            </button>
            <button onClick={handleSave} className="h-8 px-4 rounded bg-cyan-500 text-[#031018] text-[11px] font-bold tracking-widest flex items-center gap-1.5 hover:bg-cyan-400">
              <Save className="w-3.5 h-3.5" /> SAVE PLAN
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
