import { createContext, useContext, type ReactNode } from "react";
import { useTelemetryEngine } from "./useTelemetryEngine";

type Engine = ReturnType<typeof useTelemetryEngine>;

const TelemetryContext = createContext<Engine | null>(null);

export function TelemetryProvider({ children }: { children: ReactNode }) {
  const engine = useTelemetryEngine();
  return <TelemetryContext.Provider value={engine}>{children}</TelemetryContext.Provider>;
}

export function useTelemetry() {
  const ctx = useContext(TelemetryContext);
  if (!ctx) throw new Error("useTelemetry must be used within TelemetryProvider");
  return ctx;
}
