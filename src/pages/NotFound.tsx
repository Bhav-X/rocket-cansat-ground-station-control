import { Link } from "react-router";
import { Rocket, ArrowLeft, Monitor, Settings2 } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#070b18] text-zinc-100 flex flex-col">
      <div className="pointer-events-none fixed inset-0 gcs-grid-bg opacity-[0.10]" />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-sky-500/[0.04] via-transparent to-transparent" />
      <header className="sticky top-0 z-20 backdrop-blur-xl bg-[#070d1e]/80 border-b border-white/[0.06]">
        <div className="mx-auto max-w-[1280px] px-4 h-[56px] flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center">
            <Rocket className="w-4.5 h-4.5 text-white" />
          </div>
          <span className="text-[11px] font-bold tracking-[0.16em] text-white">CANSAT MISSION</span>
          <span className="hidden sm:inline text-[10px] tracking-wide text-slate-500">— Ground station</span>
          <div className="flex-1" />
          <Link to="/" className="rounded-full bg-white text-[#070b18] px-4 py-2 text-[12px] font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to overview
          </Link>
        </div>
      </header>
      <div className="relative z-10 flex-1 flex items-center justify-center px-4 py-16">
        <div className="max-w-[560px] w-full text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl gcs-panel flex items-center justify-center">
            <span className="font-mono text-[18px] font-bold tracking-tight text-sky-300">404</span>
          </div>
          <h1 className="mt-4 text-[22px] font-semibold tracking-tight text-white">This view does not exist.</h1>
          <p className="mt-2 text-[13px] leading-6 text-slate-400">
            The dashboard is available from the overview, mission control, or control centre. No additional pages are needed for team
            operations.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/" className="inline-flex items-center gap-1.5 rounded-full bg-sky-500 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-sky-400">
              Overview <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
            </Link>
            <Link to="/gcs" className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#070b18] px-5 py-2.5 text-[13px] font-semibold hover:bg-slate-100">
              <Monitor className="w-3.5 h-3.5" /> Mission Control
            </Link>
            <Link to="/control" className="inline-flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 px-5 py-2.5 text-[13px] font-medium text-slate-200 hover:bg-white/10">
              <Settings2 className="w-3.5 h-3.5" /> Control Centre
            </Link>
          </div>
          <p className="mt-8 text-[11px] tracking-wide text-slate-500 font-mono">Shared mission data · CSV logging · Local deployment</p>
        </div>
      </div>
    </div>
  );
}
