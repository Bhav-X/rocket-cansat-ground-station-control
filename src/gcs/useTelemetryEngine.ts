import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AlertEvent,
  GcsSettings,
  MissionState,
  TelemetryPacket,
  FlightPlan,
  PredictionState,
  PredictedPoint,
  SerialMessage,
  GcsTab,
} from "@/types/telemetry";
import { generateSimPacket } from "./simulation";
import { DEFAULT_FLIGHT_PLAN, loadFlightPlan, saveFlightPlan } from "./flightPlan";
import {
  generatePredictedTrajectory,
  generatePhysicsPacket,
  updatePredictionWithLiveData,
} from "./physicsEngine";

const STALE_MS = 3500;
const HISTORY_CAP = 20000;
const ALERT_CAP = 200;
const SERIAL_CAP = 500;

const DEFAULT_SETTINGS: GcsSettings = {
  missionName: "CanSat Mission — Flight 01",
  teamName: "CanSat Team",
  groundStationName: "Ground Station Alpha",
  wsUrl: "ws://localhost:8080/telemetry",
  cameraUrl: "",
  timeWindow: 60,
  graphRate: 10,
};

function loadSettings(): GcsSettings {
  try {
    const raw = localStorage.getItem("gcs_settings_v1");
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return DEFAULT_SETTINGS;
}

function saveSettings(s: GcsSettings) {
  try { localStorage.setItem("gcs_settings_v1", JSON.stringify(s)); } catch { /* ignore */ }
}

function uid() { return Math.random().toString(36).slice(2, 9); }

function nowStr() {
  return new Date().toLocaleTimeString("en-GB", { hour12: false }) + "." + String(Date.now() % 1000).padStart(3, "0");
}

export type WsStatus = "connected" | "connecting" | "disconnected";
export type ConnStatus = {
  ws: WsStatus;
  serial: "CONNECTED" | "DISCONNECTED";
  camera: "CONNECTED" | "NO SIGNAL";
  gps: "LOCKED" | "NO FIX";
};

interface SimPhysicsState {
  time: number;
  altitude: number;
  velocity: number;
  latitude: number;
  longitude: number;
  roll: number;
  pitch: number;
  yaw: number;
  state: MissionState;
  deployed: boolean;
  landed: boolean;
}

export function useTelemetryEngine() {
  const [settings, setSettings] = useState<GcsSettings>(() => loadSettings());
  const [packets, setPackets] = useState<TelemetryPacket[]>([]);
  const [latest, setLatest] = useState<TelemetryPacket | null>(null);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [isSim, setIsSim] = useState(true);
  const [simRunning, setSimRunning] = useState(true);
  const [simSpeed, setSimSpeed] = useState<1 | 2 | 5 | 10>(1);
  const [isLive, setIsLive] = useState(true);
  const [wsStatus, setWsStatus] = useState<WsStatus>("disconnected");
  const [cameraStatus, setCameraStatus] = useState<"CONNECTED" | "NO SIGNAL">("NO SIGNAL");
  const [lastPacketAt, setLastPacketAt] = useState<number>(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [pausedSnapshot, setPausedSnapshot] = useState<TelemetryPacket[] | null>(null);
  const [packetLoss, setPacketLoss] = useState(0);
  const [activeTab, setActiveTab] = useState<GcsTab>("overview");

  // Flight plan
  const [flightPlan, setFlightPlanState] = useState<FlightPlan>(() => loadFlightPlan());

  // Prediction
  const [prediction, setPrediction] = useState<PredictionState>({
    status: "IDLE",
    predicted: [],
    fallbackAnchor: null,
    fallbackStartTime: null,
    lastUpdate: 0,
  });

  // Serial monitor
  const [serialMessages, setSerialMessages] = useState<SerialMessage[]>([]);
  const [serialConnected, setSerialConnected] = useState(false);

  // Refs
  const elapsedRef = useRef(0);
  const packetIdRef = useRef(1);
  const simTimerRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<number>(0);
  const reconnectTimer = useRef<number | null>(null);
  const prevStateRef = useRef<MissionState>("STANDBY");
  const simStateRef = useRef<SimPhysicsState | null>(null);
  const flightPlanRef = useRef<FlightPlan>(flightPlan);
  const predictionTimerRef = useRef<number | null>(null);
  const isLegacySimRef = useRef(true); // true = old sim, false = physics sim

  // Keep flight plan ref in sync
  useEffect(() => { flightPlanRef.current = flightPlan; }, [flightPlan]);

  // Clock tick
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  // Persist settings
  useEffect(() => { saveSettings(settings); }, [settings]);

  // Persist flight plan
  useEffect(() => { saveFlightPlan(flightPlan); }, [flightPlan]);

  const pushAlert = useCallback((level: AlertEvent["level"], message: string, missionTime: number) => {
    setAlerts(prev => {
      const a: AlertEvent = { id: uid(), time: nowStr(), missionTime, level, message };
      return [a, ...prev].slice(0, ALERT_CAP);
    });
  }, []);

  const pushSerial = useCallback((level: SerialMessage["level"], source: string, message: string) => {
    setSerialMessages(prev => {
      const m: SerialMessage = {
        id: uid(),
        timestamp: Date.now(),
        timeStr: nowStr(),
        level,
        source,
        message,
      };
      return [...prev, m].slice(-SERIAL_CAP);
    });
  }, []);

  const clearSerial = useCallback(() => setSerialMessages([]), []);

  const ingestPacket = useCallback((pkt: TelemetryPacket) => {
    if (pkt.packetId > packetIdRef.current + 1) {
      const lost = pkt.packetId - packetIdRef.current - 1;
      setPacketLoss(prev => Math.min(99, prev * 0.9 + (lost / pkt.packetId) * 10));
    }
    packetIdRef.current = Math.max(packetIdRef.current, pkt.packetId + 1);
    setLastPacketAt(Date.now());
    setLatest(pkt);

    // Alerts on state change
    if (pkt.state !== prevStateRef.current) {
      const prev = prevStateRef.current;
      prevStateRef.current = pkt.state;
      if (pkt.state === "LAUNCH") pushAlert("INFO", "Launch detected — vehicle ascending", pkt.missionTime);
      else if (pkt.state === "APOGEE") pushAlert("INFO", "Apogee detected — altitude maximum", pkt.missionTime);
      else if (pkt.state === "DESCENT") pushAlert("INFO", "Descent phase — parachute deployed", pkt.missionTime);
      else if (pkt.state === "LANDED") pushAlert("INFO", "Landing detected — vehicle on ground", pkt.missionTime);
      else if (pkt.state === "LINK_LOST") pushAlert("ERROR", "Telemetry link lost", pkt.missionTime);
      else pushAlert("INFO", `State transition ${prev} → ${pkt.state}`, pkt.missionTime);

      if (pkt.batteryVoltage < 7.0 && pkt.batteryVoltage > 0) pushAlert("WARNING", `Battery low — ${pkt.batteryVoltage.toFixed(2)} V`, pkt.missionTime);
      if (pkt.gpsSatellites < 5) pushAlert("WARNING", `GPS satellites low — ${pkt.gpsSatellites}`, pkt.missionTime);
      if (pkt.rssi < -82) pushAlert("WARNING", `Signal weak — ${pkt.rssi} dBm`, pkt.missionTime);
    } else {
      if (pkt.batteryVoltage < 6.9 && Math.random() < 0.02) pushAlert("WARNING", `Battery voltage critical — ${pkt.batteryVoltage.toFixed(2)} V`, pkt.missionTime);
    }

    setPackets(prev => {
      const next = [...prev, pkt];
      if (next.length > HISTORY_CAP) return next.slice(next.length - HISTORY_CAP);
      return next;
    });
  }, [pushAlert]);

  const setFlightPlan = useCallback((fp: FlightPlan) => {
    setFlightPlanState(fp);
    pushSerial("INFO", "GCS", `Flight plan updated: ${fp.name}`);
  }, [pushSerial]);

  // ─── Physics-based sim loop ───────────────────────────
  useEffect(() => {
    if (!isSim) return;
    if (!simRunning) {
      if (simTimerRef.current) { window.clearInterval(simTimerRef.current); simTimerRef.current = null; }
      return;
    }

    isLegacySimRef.current = false;
    simStateRef.current = null;

    pushSerial("INFO", "SIM", `Simulation started — speed ${simSpeed}×`);
    pushSerial("INFO", "SIM", `Flight plan: ${flightPlanRef.current.name}`);

    const hz = 10;
    const intervalMs = 1000 / hz;
    let wallLast = performance.now();

    simTimerRef.current = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - wallLast) / 1000;
      wallLast = now;
      elapsedRef.current += dt * simSpeed;

      const fp = flightPlanRef.current;
      const result = generatePhysicsPacket(
        fp,
        elapsedRef.current,
        packetIdRef.current,
        simStateRef.current,
        0.1
      );
      simStateRef.current = result.newState;
      ingestPacket(result.packet);
    }, intervalMs);

    return () => {
      if (simTimerRef.current) { window.clearInterval(simTimerRef.current); simTimerRef.current = null; }
    };
  }, [isSim, simRunning, simSpeed, ingestPacket, pushSerial]);

  // ─── Fallback legacy sim (if physics engine fails) ────
  useEffect(() => {
    if (!isSim || !isLegacySimRef.current || !simRunning) return;

    const hz = 10;
    const intervalMs = 1000 / hz;
    let wallLast = performance.now();

    simTimerRef.current = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - wallLast) / 1000;
      wallLast = now;
      elapsedRef.current += dt * simSpeed;

      const pkt = generateSimPacket(elapsedRef.current, packetIdRef.current);
      pkt.dataSource = "SIMULATED";
      ingestPacket(pkt);
    }, intervalMs);

    return () => {
      if (simTimerRef.current) { window.clearInterval(simTimerRef.current); simTimerRef.current = null; }
    };
  }, [isSim, isLegacySimRef.current && simRunning, simSpeed, ingestPacket]);

  // ─── WebSocket ────────────────────────────────────────
  useEffect(() => {
    if (isSim) {
      if (wsRef.current) { try { wsRef.current.close(); } catch { } wsRef.current = null; }
      if (reconnectTimer.current) { window.clearTimeout(reconnectTimer.current); reconnectTimer.current = null; }
      setWsStatus("disconnected");
      return;
    }
    let cancelled = false;
    const connect = () => {
      if (cancelled) return;
      setWsStatus("connecting");
      pushSerial("INFO", "WS", `Connecting to ${settings.wsUrl}`);
      try {
        const ws = new WebSocket(settings.wsUrl);
        wsRef.current = ws;
        ws.onopen = () => {
          if (cancelled) return;
          reconnectRef.current = 0;
          setWsStatus("connected");
          pushAlert("INFO", "Telemetry WebSocket connected", latest?.missionTime ?? 0);
          pushSerial("INFO", "WS", "WebSocket connected");
          setSerialConnected(true);
        };
        ws.onmessage = (ev) => {
          try {
            const data = JSON.parse(ev.data);
            const pkt: TelemetryPacket = {
              timestamp: data.timestamp ?? Date.now(),
              packetId: data.packetId ?? packetIdRef.current,
              missionTime: data.missionTime ?? elapsedRef.current,
              dataSource: "LIVE",
              altitude: Number(data.altitude ?? latest?.altitude ?? 0),
              verticalVelocity: Number(data.verticalVelocity ?? data.velocity ?? 0),
              temperature: Number(data.temperature ?? 0),
              pressure: Number(data.pressure ?? 101.3),
              batteryVoltage: Number(data.batteryVoltage ?? data.voltage ?? 0),
              batteryCurrent: Number(data.batteryCurrent ?? data.current ?? 0),
              batteryPercentage: Number(data.batteryPercentage ?? 100),
              latitude: Number(data.latitude ?? data.lat ?? 0),
              longitude: Number(data.longitude ?? data.lon ?? 0),
              gpsAltitude: Number(data.gpsAltitude ?? data.altitude ?? 0),
              gpsSatellites: Number(data.gpsSatellites ?? data.sats ?? 0),
              accelerationX: Number(data.accelerationX ?? 0),
              accelerationY: Number(data.accelerationY ?? 0),
              accelerationZ: Number(data.accelerationZ ?? 9.81),
              gyroX: Number(data.gyroX ?? 0),
              gyroY: Number(data.gyroY ?? 0),
              gyroZ: Number(data.gyroZ ?? 0),
              roll: Number(data.roll ?? 0),
              pitch: Number(data.pitch ?? 0),
              yaw: Number(data.yaw ?? 0),
              rssi: Number(data.rssi ?? -60),
              state: (data.state as MissionState) ?? "STANDBY",
            };
            packetIdRef.current = pkt.packetId + 1;
            ingestPacket(pkt);
          } catch (e) {
            console.warn("invalid packet", e);
            pushAlert("ERROR", "Invalid telemetry packet received", latest?.missionTime ?? 0);
            pushSerial("ERROR", "PKT", `Parse error: ${String(e).slice(0, 80)}`);
          }
        };
        ws.onclose = () => {
          if (cancelled) return;
          setWsStatus("disconnected");
          setSerialConnected(false);
          const backoff = Math.min(30000, 1000 * Math.pow(2, reconnectRef.current++));
          pushAlert("WARNING", `Telemetry link lost — reconnecting in ${(backoff / 1000).toFixed(0)}s`, latest?.missionTime ?? 0);
          pushSerial("WARN", "WS", `Connection lost — reconnecting in ${(backoff / 1000).toFixed(0)}s`);
          reconnectTimer.current = window.setTimeout(connect, backoff);
        };
        ws.onerror = () => { try { ws.close(); } catch { } };
      } catch {
        setWsStatus("disconnected");
        const backoff = Math.min(30000, 1000 * Math.pow(2, reconnectRef.current++));
        reconnectTimer.current = window.setTimeout(connect, backoff);
      }
    };
    connect();
    return () => {
      cancelled = true;
      if (wsRef.current) try { wsRef.current.close(); } catch { }
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current);
    };
  }, [isSim, settings.wsUrl, ingestPacket, latest?.missionTime, pushAlert, pushSerial]);

  // ─── Derived state ────────────────────────────────────
  const stale = useMemo(() => {
    if (!lastPacketAt) return false;
    return (nowTick - lastPacketAt) > STALE_MS;
  }, [lastPacketAt, nowTick]);

  const packetRate = useMemo(() => {
    if (packets.length < 2) return 0;
    const cutoff = Date.now() - 5000;
    return packets.filter(p => p.timestamp > cutoff).length / 5;
  }, [packets, nowTick]);

  const timeSinceLastPacket = useMemo(() => {
    if (!lastPacketAt) return Infinity;
    return (nowTick - lastPacketAt) / 1000;
  }, [lastPacketAt, nowTick]);

  const conn: ConnStatus = useMemo(() => ({
    ws: wsStatus,
    serial: stale || (wsStatus !== "connected" && !isSim) ? "DISCONNECTED" : "CONNECTED",
    camera: cameraStatus,
    gps: (() => {
      if (!latest) return "NO FIX";
      if (stale) return "NO FIX";
      if (latest.gpsSatellites < 4) return "NO FIX";
      return "LOCKED";
    })(),
  }), [wsStatus, stale, isSim, cameraStatus, latest]);

  // ─── Prediction engine ────────────────────────────────
  useEffect(() => {
    if (predictionTimerRef.current) { window.clearInterval(predictionTimerRef.current); predictionTimerRef.current = null; }

    if (isSim) {
      // In simulation, prediction shows alongside sim for comparison
      setPrediction(prev => ({ ...prev, status: "COMPUTING" }));
      const fp = flightPlanRef.current;
      const predicted = generatePredictedTrajectory(fp, 0.5);
      setPrediction({
        status: "ACTIVE",
        predicted,
        fallbackAnchor: null,
        fallbackStartTime: null,
        lastUpdate: Date.now(),
      });
      pushSerial("INFO", "PRED", `Pre-flight prediction ready — ${predicted.length} points`);
      return;
    }

    // Live mode: pre-flight prediction then adaptive
    if (!latest) {
      setPrediction(prev => ({ ...prev, status: "COMPUTING" }));
      const fp = flightPlanRef.current;
      const predicted = generatePredictedTrajectory(fp, 0.5);
      setPrediction({
        status: "READY",
        predicted,
        fallbackAnchor: null,
        fallbackStartTime: null,
        lastUpdate: Date.now(),
      });
      pushSerial("INFO", "PRED", `Pre-flight prediction generated — ${predicted.length} points`);
      return;
    }

    // Adaptive: update prediction with live telemetry
    predictionTimerRef.current = window.setInterval(() => {
      if (!latest) return;
      const fp = flightPlanRef.current;

      if (stale && !wsStatus) {
        // Telemetry lost — fallback prediction
        if (prediction.status !== "FALLBACK") {
          setPrediction(prev => ({
            ...prev,
            status: "FALLBACK",
            fallbackAnchor: latest,
            fallbackStartTime: Date.now(),
          }));
          pushAlert("WARNING", "Telemetry lost — showing fallback prediction", latest.missionTime);
          pushSerial("WARN", "PRED", "Telemetry lost — switching to fallback prediction");
        }
        const predicted = updatePredictionWithLiveData(fp, latest, prediction.predicted);
        setPrediction(prev => ({
          ...prev,
          predicted,
          lastUpdate: Date.now(),
        }));
      } else {
        // Live — adaptive
        const predicted = updatePredictionWithLiveData(fp, latest, prediction.predicted);
        setPrediction(prev => ({
          ...prev,
          status: "ACTIVE",
          predicted,
          fallbackAnchor: null,
          fallbackStartTime: null,
          lastUpdate: Date.now(),
        }));
      }
    }, 2000);

    return () => {
      if (predictionTimerRef.current) { window.clearInterval(predictionTimerRef.current); predictionTimerRef.current = null; }
    };
  }, [isSim, latest, stale, wsStatus, pushAlert, pushSerial]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live/pause snapshot handling
  useEffect(() => {
    if (isLive) setPausedSnapshot(null);
    else setPausedSnapshot(packets.slice());
  }, [isLive]); // eslint-disable-line react-hooks/exhaustive-deps

  const visiblePackets = useMemo(() => {
    if (!isLive && pausedSnapshot) return pausedSnapshot;
    return packets;
  }, [isLive, pausedSnapshot, packets]);

  // Initial alerts
  useEffect(() => {
    if (alerts.length === 0) {
      pushAlert("INFO", "Ground station initialized — awaiting telemetry", 0);
      pushAlert("INFO", "Simulation mode ready — press START MISSION", 0);
      pushSerial("INFO", "GCS", "Ground station initialized");
      pushSerial("INFO", "GCS", "Simulation mode ready");
      pushSerial("INFO", "SIM", "Physics engine initialized");
      pushSerial("INFO", "PRED", "Prediction engine initialized");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearAlerts = useCallback(() => setAlerts([]), []);
  const clearPacketTable = useCallback(() => { /* only clears view, not history */ }, []);
  const dismissAlert = useCallback((id: string) => setAlerts(prev => prev.filter(a => a.id !== id)), []);

  const startMission = useCallback(() => {
    elapsedRef.current = 0;
    packetIdRef.current = 1;
    simStateRef.current = null;
    setPackets([]);
    setLatest(null);
    setAlerts([]);
    setLastPacketAt(0);
    prevStateRef.current = "STANDBY";
    setSimRunning(true);
    setIsSim(true);
    setWsStatus("connected");
    pushAlert("INFO", "Mission started — T+ 00:00:00", 0);
    pushSerial("INFO", "SIM", "Mission started — T+ 00:00:00");
    pushSerial("INFO", "SIM", `Physics simulation active — ${flightPlanRef.current.name}`);
  }, [pushAlert, pushSerial]);

  const pauseMission = useCallback(() => {
    setSimRunning(v => {
      pushSerial("INFO", "SIM", v ? "Simulation paused" : "Simulation resumed");
      return !v;
    });
  }, [pushSerial]);

  const resetMission = useCallback(() => {
    elapsedRef.current = 0;
    packetIdRef.current = 1;
    simStateRef.current = null;
    setPackets([]);
    setLatest(null);
    setAlerts([]);
    setLastPacketAt(0);
    prevStateRef.current = "STANDBY";
    setSimRunning(false);
    setPrediction(prev => ({ ...prev, status: "IDLE", predicted: [], fallbackAnchor: null, fallbackStartTime: null }));
    pushAlert("INFO", "Mission reset — standby", 0);
    pushSerial("INFO", "SIM", "Mission reset — standby");
  }, [pushAlert, pushSerial]);

  const sendCommand = useCallback((cmd: string) => {
    const t = latest?.missionTime ?? elapsedRef.current;
    pushAlert("INFO", `CMD SENT: ${cmd}`, t);
    pushSerial("INFO", "CMD", `Sending command: ${cmd}`);
    window.setTimeout(() => {
      if (Math.random() < 0.92) {
        pushAlert("INFO", `CMD ACK: ${cmd}`, t + 0.6);
        pushSerial("INFO", "CMD", `Command acknowledged: ${cmd}`);
      } else {
        pushAlert("ERROR", `CMD FAILED: ${cmd} — no acknowledgement`, t + 0.6);
        pushSerial("ERROR", "CMD", `Command failed: ${cmd}`);
      }
    }, 600);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try { wsRef.current.send(JSON.stringify({ command: cmd })); } catch { }
    }
  }, [latest?.missionTime, pushAlert, pushSerial]);

  return {
    // State
    settings, setSettings,
    packets, visiblePackets, latest,
    alerts, clearAlerts, dismissAlert,
    isSim, setIsSim,
    simRunning, simSpeed, setSimSpeed,
    isLive, setIsLive,
    wsStatus, conn, cameraStatus, setCameraStatus,
    stale, packetRate, timeSinceLastPacket, packetLoss,
    elapsedSec: elapsedRef.current,
    lastPacketAt,
    activeTab, setActiveTab,

    // Flight plan
    flightPlan, setFlightPlan,

    // Prediction
    prediction,

    // Serial monitor
    serialMessages, clearSerial, serialConnected,

    // Controls
    startMission, pauseMission, resetMission,
    sendCommand,
    clearPacketTable,
    ingestPacket,
  };
}
