/**
 * Mission telemetry engine.
 *
 * Single source of truth for the dashboard. Every data path (physics
 * simulation, WebSocket bridge, Web Serial radio, recorded playback) funnels
 * through `ingestPacket` → the same `TelemetryPacket` shape, so the UI never
 * has to know where a sample came from — but it always knows the provenance.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AlertEvent,
  DataSource,
  GcsSettings,
  GcsTab,
  MissionState,
  MissionSummary,
  PacketStats,
  PhaseSegment,
  PpmStats,
  SensorStatus,
  SerialMessage,
  TelemetryPacket,
  FlightPlan,
  PredictionState,
  WindStats,
} from "@/types/telemetry";
import { generateSimPacket } from "./simulation";
import { DEFAULT_FLIGHT_PLAN, loadFlightPlan, saveFlightPlan } from "./flightPlan";
import { generatePredictedTrajectory, generatePhysicsPacket, updatePredictionWithLiveData } from "./physicsEngine";
import { cardinal, parseLivePacket } from "./telemetryParse";
import { readRecordingFile, summarise, type Recording } from "./playback";
import { PACKET_BUFFER_CAPACITY, appendToBuffer, maxOf } from "./packetBuffer";

const STALE_MS = 3500;
/** Above this buffer size the O(n) derived folds are paced to 1 Hz. */
const DERIVED_EAGER_LIMIT = 50_000;
const ALERT_CAP = 250;
const SERIAL_CAP = 500;

const DEFAULT_SETTINGS: GcsSettings = {
  missionName: "CanSat Mission — Flight 01",
  teamName: "CanSat Team",
  groundStationName: "Ground Station Alpha",
  wsUrl: "ws://localhost:8080/telemetry",
  cameraUrl: "",
  timeWindow: 60,
  graphRate: 10,
  ppmConfig: {
    sensorId: "ppm1",
    name: "Gas Sensor",
    gas: "",
    unit: "ppm",
    slope: 1,
    offset: 0,
    maxValue: 1000,
    channelCal: {},
  },
  windConfig: {
    hasSpeed: false,
    label: "Wind vane",
  },
};

function loadSettings(): GcsSettings {
  try {
    const raw = localStorage.getItem("gcs_settings_v1");
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GcsSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        ppmConfig: {
          ...DEFAULT_SETTINGS.ppmConfig,
          ...(parsed.ppmConfig ?? {}),
          channelCal: { ...(parsed.ppmConfig?.channelCal ?? {}) },
        },
        windConfig: { ...DEFAULT_SETTINGS.windConfig, ...(parsed.windConfig ?? {}) },
      };
    }
  } catch {
    /* ignore corrupt settings */
  }
  return DEFAULT_SETTINGS;
}

function saveSettings(s: GcsSettings) {
  try {
    localStorage.setItem("gcs_settings_v1", JSON.stringify(s));
  } catch {
    /* ignore quota errors */
  }
}

function uid() {
  return Math.random().toString(36).slice(2, 9);
}

function nowStr() {
  return `${new Date().toLocaleTimeString("en-GB", { hour12: false })}.${String(Date.now() % 1000).padStart(3, "0")}`;
}

export type WsStatus = "connected" | "connecting" | "disconnected";
export type SerialStatus = "unsupported" | "disconnected" | "connecting" | "connected" | "error";

export type ConnStatus = {
  ws: WsStatus;
  serial: "CONNECTED" | "DISCONNECTED";
  camera: "CONNECTED" | "NO SIGNAL";
  gps: "LOCKED" | "NO FIX";
};

export interface PlaybackState {
  name: string;
  format: string;
  packets: TelemetryPacket[];
  start: number;
  end: number;
  playhead: number;
  playing: boolean;
  rate: number;
  summary: MissionSummary;
  warnings: string[];
}

interface LinkCounters {
  received: number;
  valid: number;
  invalid: number;
  duplicates: number;
  outOfOrder: number;
  gapLost: number;
  bytesIn: number;
  lastIntervalMs: number;
  jitterMs: number;
}

const EMPTY_LINK: LinkCounters = {
  received: 0,
  valid: 0,
  invalid: 0,
  duplicates: 0,
  outOfOrder: 0,
  gapLost: 0,
  bytesIn: 0,
  lastIntervalMs: 0,
  jitterMs: 0,
};

function computePhases(packets: TelemetryPacket[]): PhaseSegment[] {
  if (packets.length === 0) return [];
  const segs: PhaseSegment[] = [];
  let cur: PhaseSegment | null = null;
  for (const p of packets) {
    const state = p.state;
    if (!cur || cur.state !== state) {
      if (cur) segs.push(cur);
      cur = { state, start: p.missionTime, end: p.missionTime };
    } else {
      cur.end = p.missionTime;
    }
  }
  if (cur) segs.push(cur);
  // Merge single-sample flickers of the same phase separated by one sample.
  return segs.filter((s, i) => {
    if (i === 0) return true;
    return s.end - s.start > 0.05 || s.state !== segs[i - 1].state;
  });
}

function missionClock(): number {
  return Date.now();
}

export function useTelemetryEngine() {
  const [settings, setSettings] = useState<GcsSettings>(() => loadSettings());
  const [livePackets, setLivePackets] = useState<TelemetryPacket[]>([]);
  // The buffer is mutated in place to keep ingestion O(1), so a revision counter
  // carries the change signal that array identity used to provide.
  const [packetRevision, setPacketRevision] = useState(0);
  const [derivedTick, setDerivedTick] = useState(0);
  const [liveLatest, setLiveLatest] = useState<TelemetryPacket | null>(null);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [isSim, setIsSim] = useState(true);
  const [simRunning, setSimRunning] = useState(true);
  const [simSpeed, setSimSpeed] = useState<1 | 2 | 5 | 10>(1);
  const [isLive, setIsLive] = useState(true);
  const [wsStatus, setWsStatus] = useState<WsStatus>("disconnected");
  const [cameraStatus, setCameraStatus] = useState<"CONNECTED" | "NO SIGNAL">("NO SIGNAL");
  const [lastPacketAt, setLastPacketAt] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [pausedSnapshot, setPausedSnapshot] = useState<TelemetryPacket[] | null>(null);
  const [link, setLink] = useState<LinkCounters>(EMPTY_LINK);
  const [activeTab, setActiveTab] = useState<GcsTab>("overview");
  const [presentation, setPresentation] = useState(false);
  const [playback, setPlayback] = useState<PlaybackState | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [serialStatus, setSerialStatus] = useState<SerialStatus>(
    typeof navigator !== "undefined" && "serial" in navigator ? "disconnected" : "unsupported",
  );
  const [serialDetail, setSerialDetail] = useState("No radio connected");
  const [baudRate, setBaudRate] = useState(115200);
  const [cameraVideo, setCameraVideoState] = useState<{ name: string; url: string } | null>(null);
  // Clip time = mission time + offset. Held here (not in the panel) so the
  // alignment survives tab switches and is shared by every camera view.
  const [cameraOffset, setCameraOffset] = useState(0);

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
  const reconnectRef = useRef(0);
  const reconnectTimer = useRef<number | null>(null);
  const prevStateRef = useRef<MissionState>("STANDBY");
  const simStateRef = useRef<any>(null);
  const flightPlanRef = useRef<FlightPlan>(flightPlan);
  const latestRef = useRef<TelemetryPacket | null>(null);
  const lastIdRef = useRef(0);
  const lastTsRef = useRef(0);
  const playbackRef = useRef<PlaybackState | null>(null);
  const simWasRunningRef = useRef(true);
  const serialPortRef = useRef<any>(null);
  const serialReaderRef = useRef<any>(null);
  const serialT0Ref = useRef<number | null>(null);
  const serialPacketIdRef = useRef(1);
  const gpsLockedRef = useRef(false);
  const lowBatteryWarnedRef = useRef(false);
  const lowSatWarnedRef = useRef(false);
  const weakSignalWarnedRef = useRef(false);
  const playbackTickRef = useRef<number | null>(null);
  const t0Ref = useRef<number>(Date.now());

  useEffect(() => {
    flightPlanRef.current = flightPlan;
  }, [flightPlan]);
  useEffect(() => {
    latestRef.current = liveLatest;
  }, [liveLatest]);
  useEffect(() => {
    playbackRef.current = playback;
  }, [playback]);

  // Clock for staleness / UTC display
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);
  useEffect(() => {
    saveFlightPlan(flightPlan);
  }, [flightPlan]);

  const pushAlert = useCallback(
    (level: AlertEvent["level"], message: string, missionTime: number, category: AlertEvent["category"] = "SYSTEM") => {
      setAlerts((prev) => {
        // De-duplicate identical consecutive messages (avoids alert spam at 10 Hz).
        if (prev[0]?.message === message && prev[0]?.level === level) return prev;
        const a: AlertEvent = { id: uid(), time: nowStr(), missionTime, level, message, category };
        return [a, ...prev].slice(0, ALERT_CAP);
      });
    },
    [],
  );

  const pushSerial = useCallback((level: SerialMessage["level"], source: string, message: string) => {
    setSerialMessages((prev) => {
      const m: SerialMessage = { id: uid(), timestamp: Date.now(), timeStr: nowStr(), level, source, message };
      return [...prev, m].slice(-SERIAL_CAP);
    });
  }, []);

  const clearSerial = useCallback(() => setSerialMessages([]), []);

  const noteInvalid = useCallback((reason: string) => {
    setLink((prev) => ({ ...prev, invalid: prev.invalid + 1 }));
    pushSerial("WARN", "PKT", `Rejected frame: ${reason}`);
  }, [pushSerial]);

  const ingestPacket = useCallback(
    (pkt: TelemetryPacket) => {
      const now = Date.now();
      const prevId = lastIdRef.current;
      const interval = lastTsRef.current ? now - lastTsRef.current : 0;

      setLink((prev) => {
        const duplicate = pkt.packetId > 0 && pkt.packetId === prevId;
        const outOfOrder = pkt.packetId > 0 && pkt.packetId < prevId;
        const gap = pkt.packetId > prevId + 1 && prevId > 0 ? pkt.packetId - prevId - 1 : 0;
        return {
          ...prev,
          received: prev.received + 1,
          valid: prev.valid + 1,
          duplicates: prev.duplicates + (duplicate || outOfOrder ? 1 : 0),
          outOfOrder: prev.outOfOrder + (outOfOrder ? 1 : 0),
          gapLost: prev.gapLost + gap,
          lastIntervalMs: interval,
          jitterMs: prev.lastIntervalMs ? Math.abs(interval - prev.lastIntervalMs) : prev.jitterMs,
        };
      });

      if (pkt.packetId > 0) lastIdRef.current = pkt.packetId;
      lastTsRef.current = now;
      setLastPacketAt(now);
      setLiveLatest(pkt);

      // Phase transitions
      if (pkt.state !== prevStateRef.current) {
        const prev = prevStateRef.current;
        prevStateRef.current = pkt.state;
        if (pkt.state === "LAUNCH") pushAlert("INFO", "Launch detected — vehicle has left the pad", pkt.missionTime, "FLIGHT");
        else if (pkt.state === "APOGEE") pushAlert("INFO", "Apogee — maximum altitude reached", pkt.missionTime, "FLIGHT");
        else if (pkt.state === "DESCENT") pushAlert("INFO", "Descent — parachute phase", pkt.missionTime, "FLIGHT");
        else if (pkt.state === "LANDED") pushAlert("INFO", "Landed — vehicle at rest", pkt.missionTime, "FLIGHT");
        else if (pkt.state === "LINK_LOST") pushAlert("ERROR", "Telemetry link lost", pkt.missionTime, "LINK");
        else pushAlert("INFO", `Phase ${prev} → ${pkt.state}`, pkt.missionTime, "FLIGHT");
      }

      // Threshold alerts (latched so they only fire on entering the bad range)
      const gpsOk = pkt.gpsSatellites >= 4;
      if (gpsOk && !gpsLockedRef.current) {
        gpsLockedRef.current = true;
        pushAlert("INFO", `GNSS lock acquired — ${pkt.gpsSatellites} satellites`, pkt.missionTime, "GPS");
      } else if (!gpsOk && gpsLockedRef.current) {
        gpsLockedRef.current = false;
        pushAlert("WARNING", `GNSS fix lost — ${pkt.gpsSatellites} satellites`, pkt.missionTime, "GPS");
      }
      const battery = pkt.batteryVoltage;
      if (battery > 0 && battery < 7 && !lowBatteryWarnedRef.current) {
        lowBatteryWarnedRef.current = true;
        pushAlert("WARNING", `Battery low — ${battery.toFixed(2)} V`, pkt.missionTime, "POWER");
      }
      if (battery >= 7.2) lowBatteryWarnedRef.current = false;
      if (pkt.gpsSatellites > 0 && pkt.gpsSatellites < 5 && !lowSatWarnedRef.current) {
        lowSatWarnedRef.current = true;
        pushAlert("WARNING", `Weak GNSS constellation — ${pkt.gpsSatellites} satellites`, pkt.missionTime, "GPS");
      }
      if (pkt.gpsSatellites >= 5) lowSatWarnedRef.current = false;
      if (pkt.rssi !== 0 && pkt.rssi < -82 && !weakSignalWarnedRef.current) {
        weakSignalWarnedRef.current = true;
        pushAlert("WARNING", `Signal weak — ${pkt.rssi.toFixed(0)} dBm`, pkt.missionTime, "LINK");
      }
      if (pkt.rssi >= -76) weakSignalWarnedRef.current = false;

      setLivePackets((prev) => {
        // Ignore exact repeats (same packet id + timestamp) to keep graphs clean.
        const last = prev[prev.length - 1];
        if (last && last.packetId === pkt.packetId && last.timestamp === pkt.timestamp) return prev;
        return appendToBuffer(prev, pkt);
      });
      setPacketRevision((r) => r + 1);
    },
    [pushAlert],
  );

  const setFlightPlan = useCallback(
    (fp: FlightPlan) => {
      setFlightPlanState(fp);
      pushSerial("INFO", "GCS", `Flight plan updated: ${fp.name}`);
    },
    [pushSerial],
  );

  // ─── Simulation loop ──────────────────────────────────
  const playbackActive = playback !== null;

  useEffect(() => {
    if (!isSim || !simRunning || playbackActive) {
      if (simTimerRef.current) {
        window.clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }
      return;
    }

    const intervalMs = 100;
    let wallLast = performance.now();
    pushSerial("INFO", "SIM", `Simulation running — ${simSpeed}× · ${flightPlanRef.current.name}`);

    simTimerRef.current = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - wallLast) / 1000);
      wallLast = now;
      elapsedRef.current += dt * simSpeed;

      try {
        const result = generatePhysicsPacket(flightPlanRef.current, elapsedRef.current, packetIdRef.current, simStateRef.current, 0.1);
        simStateRef.current = result.newState;
        packetIdRef.current += 1;
        ingestPacket(result.packet);
      } catch (e) {
        // Physics engine failure must not stop the station — fall back to the
        // legacy analytic profile for this frame.
        const pkt = generateSimPacket(elapsedRef.current, packetIdRef.current);
        pkt.dataSource = "SIMULATED";
        packetIdRef.current += 1;
        ingestPacket(pkt);
        pushSerial("ERROR", "SIM", `Physics step failed: ${String(e).slice(0, 90)}`);
      }
    }, intervalMs);

    return () => {
      if (simTimerRef.current) {
        window.clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }
    };
  }, [isSim, simRunning, simSpeed, playbackActive, ingestPacket, pushSerial]);

  // ─── WebSocket bridge ─────────────────────────────────
  useEffect(() => {
    if (isSim) {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          /* ignore */
        }
        wsRef.current = null;
      }
      if (reconnectTimer.current) {
        window.clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
      setWsStatus("disconnected");
      setSerialConnected(false);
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
          t0Ref.current = Date.now();
          setWsStatus("connected");
          setSerialConnected(true);
          setSerialDetail(`WebSocket ${settings.wsUrl}`);
          pushAlert("INFO", "Telemetry bridge connected", latestRef.current?.missionTime ?? 0, "LINK");
          pushSerial("INFO", "WS", "WebSocket connected — awaiting frames");
        };
        ws.onmessage = (ev) => {
          const text = typeof ev.data === "string" ? ev.data : "";
          const bytes = text.length;
          const res = parseLivePacket(text, {
            source: "LIVE",
            packetId: packetIdRef.current,
            t0: t0Ref.current,
            missionTime: elapsedRef.current,
          });
          setLink((prev) => ({ ...prev, bytesIn: prev.bytesIn + bytes }));
          if (!res.packet) {
            noteInvalid(res.reason ?? "unparseable frame");
            return;
          }
          packetIdRef.current = res.packet.packetId + 1;
          ingestPacket(res.packet);
        };
        ws.onclose = () => {
          if (cancelled) return;
          setWsStatus("disconnected");
          setSerialConnected(false);
          setSerialDetail("WebSocket closed");
          const backoff = Math.min(30000, 1000 * Math.pow(2, reconnectRef.current++));
          pushAlert("WARNING", `Telemetry link lost — retrying in ${(backoff / 1000).toFixed(0)}s`, latestRef.current?.missionTime ?? 0, "LINK");
          pushSerial("WARN", "WS", `Connection lost — retrying in ${(backoff / 1000).toFixed(0)}s`);
          reconnectTimer.current = window.setTimeout(connect, backoff);
        };
        ws.onerror = () => {
          try {
            ws.close();
          } catch {
            /* ignore */
          }
        };
      } catch {
        setWsStatus("disconnected");
        const backoff = Math.min(30000, 1000 * Math.pow(2, reconnectRef.current++));
        pushSerial("ERROR", "WS", `Could not open socket — retrying in ${(backoff / 1000).toFixed(0)}s`);
        reconnectTimer.current = window.setTimeout(connect, backoff);
      }
    };

    connect();
    return () => {
      cancelled = true;
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          /* ignore */
        }
      }
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current);
    };
  }, [isSim, settings.wsUrl, ingestPacket, noteInvalid, pushAlert, pushSerial]);

  // ─── Web Serial ground-station radio ──────────────────
  const disconnectSerial = useCallback(async () => {
    try {
      if (serialReaderRef.current) await serialReaderRef.current.cancel();
    } catch {
      /* ignore */
    }
    try {
      if (serialPortRef.current) await serialPortRef.current.close();
    } catch {
      /* ignore */
    }
    serialReaderRef.current = null;
    serialPortRef.current = null;
    setSerialStatus(typeof navigator !== "undefined" && "serial" in navigator ? "disconnected" : "unsupported");
    setSerialDetail("Radio disconnected");
    setSerialConnected(false);
    pushSerial("INFO", "SERIAL", "Serial radio disconnected");
  }, [pushSerial]);

  const connectSerial = useCallback(
    async (baud = baudRate) => {
      const nav = navigator as any;
      if (!nav.serial) {
        setSerialStatus("unsupported");
        setSerialDetail("Web Serial unavailable — use the WebSocket bridge");
        pushAlert("WARNING", "Web Serial is not available in this browser (Chrome/Edge on https or localhost required)", 0, "SYSTEM");
        return;
      }
      setSerialStatus("connecting");
      setSerialDetail("Requesting serial port…");
      try {
        const port = await nav.serial.requestPort();
        await port.open({ baudRate: baud });
        serialPortRef.current = port;
        serialT0Ref.current = null;
        serialPacketIdRef.current = 1;
        setSerialStatus("connected");
        setSerialDetail(`Serial ${baud} baud`);
        setSerialConnected(true);
        setIsSim(false);
        setIsLive(true);
        pushAlert("INFO", `Ground-station radio connected at ${baud} baud`, 0, "LINK");
        pushSerial("INFO", "SERIAL", `Port opened at ${baud} baud — reading newline-delimited telemetry`);

        const decoder = new TextDecoder();
        let buffer = "";
        const reader = port.readable.getReader();
        serialReaderRef.current = reader;
        // Read until the stream closes / the user disconnects.
        (async () => {
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split(/\r?\n/);
              buffer = lines.pop() ?? "";
              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line) continue;
                setLink((prev) => ({ ...prev, bytesIn: prev.bytesIn + line.length }));
                const res = parseLivePacket(line, {
                  source: "LIVE",
                  packetId: serialPacketIdRef.current,
                  missionTime: serialT0Ref.current ? (Date.now() - serialT0Ref.current) / 1000 : 0,
                });
                if (!res.packet) {
                  noteInvalid(res.reason ?? "unparsed serial line");
                  pushSerial("RAW", "SERIAL", line.slice(0, 140));
                  continue;
                }
                if (serialT0Ref.current === null) serialT0Ref.current = res.packet.timestamp;
                if (!res.hasMissionTime) {
                  res.packet.missionTime = Math.max(0, Math.round(((res.packet.timestamp - serialT0Ref.current) / 1000) * 1000) / 1000);
                }
                res.packet.packetId = serialPacketIdRef.current++;
                ingestPacket(res.packet);
              }
            }
          } catch (e) {
            if (serialStatus === "connected") {
              setSerialStatus("error");
              setSerialDetail(String(e).slice(0, 80));
              pushAlert("ERROR", "Serial radio read error — link dropped", 0, "LINK");
            }
          } finally {
            setSerialConnected(false);
          }
        })();
      } catch (e) {
        setSerialStatus("error");
        setSerialDetail(String(e).slice(0, 90));
        pushSerial("ERROR", "SERIAL", `Open failed: ${String(e).slice(0, 100)}`);
      }
    },
    [baudRate, ingestPacket, noteInvalid, pushAlert, pushSerial, serialStatus],
  );

  // Cleanup serial on unmount
  useEffect(() => {
    return () => {
      try {
        serialReaderRef.current?.cancel?.();
        serialPortRef.current?.close?.();
      } catch {
        /* ignore */
      }
    };
  }, []);

  // ─── Derived live state ───────────────────────────────
  const stale = useMemo(() => {
    if (playbackActive) return false;
    if (!lastPacketAt) return false;
    return nowTick - lastPacketAt > STALE_MS;
  }, [lastPacketAt, nowTick, playbackActive]);

  const packetRate = useMemo(() => {
    if (livePackets.length < 2) return 0;
    const slice = livePackets.slice(-40);
    const span = (slice[slice.length - 1].timestamp - slice[0].timestamp) / 1000;
    return span > 0.2 ? (slice.length - 1) / span : 0;
  }, [livePackets]);

  const timeSinceLastPacket = useMemo(() => {
    if (!lastPacketAt) return Infinity;
    return (nowTick - lastPacketAt) / 1000;
  }, [lastPacketAt, nowTick]);

  const conn: ConnStatus = useMemo(
    () => ({
      ws: wsStatus,
      serial: stale || (wsStatus !== "connected" && !isSim && serialStatus !== "connected") ? "DISCONNECTED" : "CONNECTED",
      camera: cameraStatus,
      gps: !liveLatest || stale ? "NO FIX" : liveLatest.gpsSatellites >= 4 ? "LOCKED" : "NO FIX",
    }),
    [wsStatus, stale, isSim, cameraStatus, liveLatest, serialStatus],
  );

  // ─── Prediction engine ────────────────────────────────
  const predictionLatestRef = useRef<TelemetryPacket | null>(null);
  useEffect(() => {
    predictionLatestRef.current = liveLatest;
  }, [liveLatest]);

  useEffect(() => {
    const fp = flightPlanRef.current;
    if (isSim) {
      const predicted = generatePredictedTrajectory(fp, 0.5);
      setPrediction({ status: "ACTIVE", predicted, fallbackAnchor: null, fallbackStartTime: null, lastUpdate: Date.now() });
      return;
    }
    const predicted = generatePredictedTrajectory(fp, 0.5);
    setPrediction({ status: "READY", predicted, fallbackAnchor: null, fallbackStartTime: null, lastUpdate: Date.now() });
  }, [isSim, flightPlan]);

  useEffect(() => {
    if (isSim) return;
    const id = window.setInterval(() => {
      const last = predictionLatestRef.current;
      if (!last) return;
      const fp = flightPlanRef.current;
      const predicted = updatePredictionWithLiveData(fp, last, prediction.predicted);
      setPrediction((prev) => ({ ...prev, predicted, lastUpdate: Date.now() }));
    }, 4000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSim]);

  // ─── Playback engine ──────────────────────────────────
  const slicedPlayback = useMemo(() => {
    if (!playback) return null;
    const t = playback.playhead;
    // Binary search the last packet at or before the playhead.
    let lo = 0;
    let hi = playback.packets.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (playback.packets[mid].missionTime <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo === playback.packets.length ? playback.packets : playback.packets.slice(0, Math.max(1, lo));
  }, [playback]);

  const packets = useMemo(() => slicedPlayback ?? livePackets, [slicedPlayback, livePackets]);

  // Pace the whole-buffer folds once the history is large: recomputing them per
  // packet would cost tens of milliseconds per frame at a large buffer.
  // Below the limit live data recomputes on every packet. Playback always uses
  // the 1 Hz tick: its packets change every animation frame, and packetRevision
  // only moves on live ingest, so keying replay on it froze every aggregate at
  // the first replayed packet ("1 sample" next to a thousands-sample profile).
  const derivedKey = playback || packets.length > DERIVED_EAGER_LIMIT ? derivedTick : packetRevision;

  useEffect(() => {
    const id = window.setInterval(() => setDerivedTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  const latest = useMemo(() => {
    if (slicedPlayback && slicedPlayback.length) return slicedPlayback[slicedPlayback.length - 1];
    return liveLatest;
  }, [slicedPlayback, liveLatest]);

  useEffect(() => {
    if (!playback || !playback.playing) return;
    let last = performance.now();
    playbackTickRef.current = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setPlayback((prev) => {
        if (!prev || !prev.playing) return prev;
        const next = Math.min(prev.end, prev.playhead + dt * prev.rate);
        const done = next >= prev.end;
        return { ...prev, playhead: next, playing: !done };
      });
    }, 100);
    return () => {
      if (playbackTickRef.current) window.clearInterval(playbackTickRef.current);
      playbackTickRef.current = null;
    };
  }, [playback?.playing, playback?.rate, playback?.end]);

  const loadRecording = useCallback(
    async (file: File) => {
      setPlaybackError(null);
      try {
        const rec: Recording = await readRecordingFile(file);
        if (rec.packets.length === 0) throw new Error("Recording contains no usable packets");
        simWasRunningRef.current = simRunning;
        setSimRunning(false);
        setPlayback({
          name: rec.name,
          format: rec.format,
          packets: rec.packets,
          start: rec.packets[0].missionTime,
          end: rec.packets[rec.packets.length - 1].missionTime,
          playhead: rec.packets[0].missionTime,
          playing: true,
          rate: 1,
          summary: rec.summary,
          warnings: rec.warnings,
        });
        setActiveTab("overview");
        pushAlert("INFO", `Recorded flight loaded — ${rec.name} (${rec.packets.length.toLocaleString()} packets, ${rec.format})`, 0, "PLAYBACK");
        pushSerial("INFO", "PLAYBACK", `Loaded ${rec.name}: ${rec.packets.length} packets, ${rec.format}`);
        rec.warnings.forEach((w) => pushSerial("WARN", "PLAYBACK", w));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setPlaybackError(msg);
        pushAlert("ERROR", `Recording import failed — ${msg}`, 0, "PLAYBACK");
        pushSerial("ERROR", "PLAYBACK", msg);
      }
    },
    [pushAlert, pushSerial, simRunning],
  );

  /** Replay packets already buffered in this session (no file needed). */
  const startPlaybackFromPackets = useCallback(
    (pkts: TelemetryPacket[], name: string) => {
      if (pkts.length < 2) return;
      const summary = summarise(pkts, name, "SESSION");
      simWasRunningRef.current = simRunning;
      setSimRunning(false);
      setPlayback({
        name,
        format: "BUFFER",
        packets: pkts.slice(),
        start: summary.start,
        end: summary.end,
        playhead: summary.start,
        playing: true,
        rate: 1,
        summary,
        warnings: ["Replayed from this session's in-memory buffer."],
      });
      setActiveTab("overview");
      pushAlert("INFO", `Replaying buffered session — ${pkts.length.toLocaleString()} packets`, 0, "PLAYBACK");
    },
    [pushAlert, simRunning],
  );

  const stopPlayback = useCallback(() => {
    setPlayback(null);
    setPlaybackError(null);
    if (isSim && simWasRunningRef.current) setSimRunning(true);
    pushAlert("INFO", "Playback stopped — live link restored", 0, "PLAYBACK");
    pushSerial("INFO", "PLAYBACK", "Playback stopped");
  }, [isSim, pushAlert, pushSerial]);

  const togglePlayback = useCallback(() => {
    setPlayback((prev) => {
      if (!prev) return prev;
      if (!prev.playing && prev.playhead >= prev.end) return { ...prev, playhead: prev.start, playing: true };
      return { ...prev, playing: !prev.playing };
    });
  }, []);

  const seekPlayback = useCallback((t: number) => {
    setPlayback((prev) => (prev ? { ...prev, playhead: Math.max(prev.start, Math.min(prev.end, t)) } : prev));
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    setPlayback((prev) => (prev ? { ...prev, rate } : prev));
  }, []);

  const restartPlayback = useCallback(() => {
    setPlayback((prev) => (prev ? { ...prev, playhead: prev.start, playing: true } : prev));
  }, []);

  // ─── Mission-derived state ────────────────────────────
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const phases = useMemo(() => computePhases(packets), [derivedKey]);

  const playbackRateDisplay = useMemo(() => {
    if (!playback) return 0;
    return playback.summary.sampleHz;
  }, [playback]);

  const packetStats: PacketStats = useMemo(() => {
    const totalAttempted = link.gapLost + link.received;
    return {
      received: link.received,
      valid: link.valid,
      invalid: link.invalid,
      duplicates: link.duplicates,
      outOfOrder: link.outOfOrder,
      gapLost: link.gapLost,
      lossPct: totalAttempted > 0 ? (link.gapLost / totalAttempted) * 100 : 0,
      rateHz: playbackActive ? playbackRateDisplay : packetRate,
      bytesIn: link.bytesIn,
      lastIntervalMs: link.lastIntervalMs,
      jitterMs: link.jitterMs,
    };
  }, [link, packetRate, playbackActive, playbackRateDisplay]);

  const sourceLabel: DataSource = playbackActive ? "RECORDED" : isSim ? "SIMULATED" : "LIVE";

  const sensorHealth: SensorStatus[] = useMemo(() => {
    const source: SensorStatus["source"] = playbackActive ? "RECORDED" : isSim ? "SIM" : "LIVE";
    const p = latest;
    const has = (fn: (p: TelemetryPacket) => boolean) => !!p && fn(p);
    const stateFor = (present: boolean, warn = false, err = false): SensorStatus["state"] =>
      !p ? "ABSENT" : err ? "ERROR" : stale ? "STALE" : !present ? "ABSENT" : warn ? "WARN" : "OK";

    const imuPresent = has((p) => p.accelerationX !== 0 || p.accelerationY !== 0 || p.accelerationZ !== 0 || p.gyroX !== 0 || p.gyroY !== 0 || p.gyroZ !== 0);
    const baroPresent = has((p) => p.pressure > 0);
    const gnssPresent = has((p) => p.gpsSatellites > 0 || p.latitude !== 0);
    const powerPresent = has((p) => p.batteryVoltage > 0);
    const radioPresent = has((p) => p.rssi !== 0);
    const ppmPresent = has((p) => p.ppm !== undefined || (p.ppmChannels?.length ?? 0) > 0);
    const windPresent = has((p) => p.windDirection !== undefined);
    const windSpeedPresent = has((p) => p.windSpeed !== undefined);
    const tempPresent = has((p) => p.temperature !== 0);
    const humPresent = has((p) => p.humidity !== undefined);

    // Report the channel that is actually fitted: a PM2.5 payload must not be
    // labelled in ppm, and an MQ-2 must not be labelled "PPM GAS SENSOR".
    const primaryChannel = p?.ppmChannels?.[0];
    const ppmDetail = !ppmPresent
      ? "NOT FITTED"
      : primaryChannel
        ? `${primaryChannel.name || primaryChannel.id} ${primaryChannel.value.toFixed(primaryChannel.unit === "ppm" ? 0 : 1)} ${primaryChannel.unit}`
        : `${p?.ppm?.toFixed(0) ?? "—"} ${settings.ppmConfig.unit}`;

    return [
      { id: "imu", label: "IMU / ATTITUDE", state: stateFor(imuPresent), detail: `${imuPresent ? "ACCEL + GYRO" : "NO DATA"}`, source },
      { id: "baro", label: "BAROMETER", state: stateFor(baroPresent), detail: baroPresent ? `${p?.pressure.toFixed(1)} kPa` : "NO DATA", source },
      { id: "gnss", label: "GNSS RECEIVER", state: stateFor(gnssPresent, (p?.gpsSatellites ?? 0) < 4), detail: gnssPresent ? `${p?.gpsSatellites} SATS` : "NO FIX", source },
      { id: "power", label: "POWER / BATTERY", state: stateFor(powerPresent, (p?.batteryVoltage ?? 9) < 7.4), detail: powerPresent ? `${p?.batteryVoltage.toFixed(2)} V` : "NO DATA", source },
      { id: "radio", label: "RADIO TELEMETRY", state: stateFor(radioPresent, (p?.rssi ?? -50) < -80), detail: radioPresent ? `${p?.rssi.toFixed(0)} dBm` : "NO DATA", source },
      { id: "env", label: "TEMPERATURE", state: stateFor(tempPresent), detail: tempPresent ? `${p?.temperature.toFixed(1)} °C` : "NO DATA", source },
      { id: "humidity", label: "HUMIDITY", state: stateFor(humPresent), detail: humPresent ? `${p?.humidity?.toFixed(1)} % RH` : "NOT FITTED", source },
      { id: "ppm", label: "AIR-QUALITY SENSOR", state: stateFor(ppmPresent), detail: ppmDetail, source },
      { id: "wind", label: "WIND SENSOR", state: stateFor(windPresent), detail: windPresent ? `DIR ${Math.round(p?.windDirection ?? 0)}°` : "NOT FITTED", source },
      { id: "wind-speed", label: "ANEMOMETER", state: stateFor(windSpeedPresent), detail: windSpeedPresent ? `${p?.windSpeed?.toFixed(1)} m/s` : "NOT FITTED", source },
    ];
  }, [latest, stale, playbackActive, isSim, settings.ppmConfig.unit]);

  const ppmStats: PpmStats[] = useMemo(() => {
    const cfg = settings.ppmConfig;
    // The global slope/offset belongs to the configured single sensor (the flat
    // `ppm` field). Each channel carries its own calibration and defaults to
    // identity, so a gas slope can never rescale µg/m³ particulate readings.
    const cal = (v: number) => v * (Number.isFinite(cfg.slope) ? cfg.slope : 1) + (Number.isFinite(cfg.offset) ? cfg.offset : 0);
    const calChannel = (id: string, v: number) => {
      const entry = cfg.channelCal?.[id];
      if (!entry) return v;
      const slope = Number.isFinite(entry.slope) ? entry.slope : 1;
      const offset = Number.isFinite(entry.offset) ? entry.offset : 0;
      return v * slope + offset;
    };
    const byId = new Map<string, { name: string; unit: string; values: number[]; updatedAt: number }>();

    for (const p of packets) {
      const channels = p.ppmChannels ?? [];
      for (const c of channels) {
        const entry = byId.get(c.id) ?? { name: c.name || c.id, unit: c.unit || cfg.unit, values: [], updatedAt: p.timestamp };
        entry.values.push(calChannel(c.id, c.value));
        entry.updatedAt = p.timestamp;
        byId.set(c.id, entry);
      }
      if (p.ppm !== undefined && channels.length === 0) {
        const entry = byId.get(cfg.sensorId) ?? { name: cfg.name, unit: cfg.unit, values: [], updatedAt: p.timestamp };
        entry.values.push(cal(p.ppm));
        entry.updatedAt = p.timestamp;
        byId.set(cfg.sensorId, entry);
      }
    }

    return [...byId.entries()].map(([id, e]) => {
      // Fold with a loop: Math.min/max(...values) overflows the call stack once
      // the buffer holds hundreds of thousands of samples.
      let min = 0;
      let max = 0;
      let sum = 0;
      for (let i = 0; i < e.values.length; i++) {
        const v = e.values[i];
        if (i === 0 || v < min) min = v;
        if (i === 0 || v > max) max = v;
        sum += v;
      }
      return {
        id,
        name: e.name,
        unit: e.unit,
        current: e.values[e.values.length - 1] ?? 0,
        min,
        max,
        avg: e.values.length ? sum / e.values.length : 0,
        samples: e.values.length,
        updatedAt: e.updatedAt,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derivedKey, settings.ppmConfig]);

  const windStats: WindStats = useMemo(() => {
    const dirs = packets.map((p) => p.windDirection).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const speeds = packets.map((p) => p.windSpeed).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (dirs.length === 0) {
      return { available: false, speedAvailable: speeds.length > 0, direction: 0, cardinal: "—", speed: null, avgSpeed: null, maxSpeed: null, avgDirection: null, samples: 0 };
    }
    const toRad = (d: number) => (d * Math.PI) / 180;
    const sin = dirs.reduce((a, d) => a + Math.sin(toRad(d)), 0);
    const cos = dirs.reduce((a, d) => a + Math.cos(toRad(d)), 0);
    const avgDirection = ((Math.atan2(sin / dirs.length, cos / dirs.length) * 180) / Math.PI + 360) % 360;
    const latestDir = dirs[dirs.length - 1];
    return {
      available: true,
      speedAvailable: speeds.length > 0,
      direction: latestDir,
      cardinal: cardinal(latestDir),
      speed: speeds.length ? speeds[speeds.length - 1] : null,
      avgSpeed: speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : null,
      maxSpeed: speeds.length ? maxOf(speeds) : null,
      avgDirection,
      samples: dirs.length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derivedKey]);

  // Recompute the live mission summary every 25 packets instead of every frame
  // (the fold is O(n) and would otherwise run on every frame of a 1M buffer).
  const summaryBucket =
    packets.length > DERIVED_EAGER_LIMIT ? derivedTick : Math.floor(packetRevision / 25);
  const sessionSummary: MissionSummary | null = useMemo(() => {
    if (packets.length === 0) return null;
    if (playback) return playback.summary;
    return summarise(packets, settings.missionName, isSim ? "SIMULATION" : "SESSION");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryBucket, playback, settings.missionName, isSim, packets.length === 0]);

  // ─── Controls ─────────────────────────────────────────
  const clearAlerts = useCallback(() => setAlerts([]), []);
  const clearPacketTable = useCallback(() => {
    /* view-only clear — history is preserved for CSV export */
  }, []);
  const dismissAlert = useCallback((id: string) => setAlerts((prev) => prev.filter((a) => a.id !== id)), []);

  const startMission = useCallback(() => {
    if (playbackRef.current) setPlayback(null);
    elapsedRef.current = 0;
    packetIdRef.current = 1;
    simStateRef.current = null;
    lastIdRef.current = 0;
    lastTsRef.current = 0;
    setLivePackets([]);
    setLiveLatest(null);
    setAlerts([]);
    setLink(EMPTY_LINK);
    setLastPacketAt(0);
    prevStateRef.current = "STANDBY";
    gpsLockedRef.current = false;
    lowBatteryWarnedRef.current = false;
    lowSatWarnedRef.current = false;
    weakSignalWarnedRef.current = false;
    setSimRunning(true);
    setIsSim(true);
    setIsLive(true);
    pushAlert("INFO", `Mission started — ${missionClock() ? "T+ 00:00:00" : ""}`, 0, "FLIGHT");
    pushSerial("INFO", "SIM", `Mission started — ${flightPlanRef.current.name}`);
  }, [pushAlert, pushSerial]);

  const pauseMission = useCallback(() => {
    setSimRunning((v) => {
      pushSerial("INFO", "SIM", v ? "Simulation paused" : "Simulation resumed");
      return !v;
    });
  }, [pushSerial]);

  const resetMission = useCallback(() => {
    elapsedRef.current = 0;
    packetIdRef.current = 1;
    simStateRef.current = null;
    lastIdRef.current = 0;
    lastTsRef.current = 0;
    setLivePackets([]);
    setLiveLatest(null);
    setAlerts([]);
    setLink(EMPTY_LINK);
    setLastPacketAt(0);
    prevStateRef.current = "STANDBY";
    setSimRunning(false);
    setPrediction((prev) => ({ ...prev, status: "IDLE", predicted: [], fallbackAnchor: null, fallbackStartTime: null }));
    pushAlert("INFO", "Mission reset — standby", 0, "SYSTEM");
    pushSerial("INFO", "SIM", "Mission reset — standby");
  }, [pushAlert, pushSerial]);

  const sendCommand = useCallback(
    (cmd: string) => {
      const t = latest?.missionTime ?? elapsedRef.current;
      pushAlert("INFO", `CMD SENT: ${cmd}`, t, "CMD");
      pushSerial("INFO", "CMD", `Sending command: ${cmd}`);
      window.setTimeout(() => {
        const ok = Math.random() < 0.92;
        pushAlert(ok ? "INFO" : "ERROR", ok ? `CMD ACK: ${cmd}` : `CMD FAILED: ${cmd} — no acknowledgement`, t + 0.6, "CMD");
        pushSerial(ok ? "INFO" : "ERROR", "CMD", ok ? `Command acknowledged: ${cmd}` : `Command failed: ${cmd}`);
      }, 600);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ command: cmd }));
        } catch {
          /* ignore */
        }
      }
    },
    [latest?.missionTime, pushAlert, pushSerial],
  );

  const reconnectLink = useCallback(() => {
    reconnectRef.current = 0;
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        /* ignore */
      }
    }
    if (isSim) setIsSim(false);
  }, [isSim]);

  const setCameraVideo = useCallback((file: File | null) => {
    setCameraVideoState((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return file ? { name: file.name, url: URL.createObjectURL(file) } : null;
    });
  }, []);

  // Pause live/pause snapshot handling
  useEffect(() => {
    if (isLive) setPausedSnapshot(null);
    else setPausedSnapshot(packets.slice());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive]);

  const visiblePackets = useMemo(() => {
    if (playbackActive) return packets;
    if (!isLive && pausedSnapshot) return pausedSnapshot;
    return packets;
  }, [isLive, pausedSnapshot, packets, playbackActive]);

  // Initial boot messages
  useEffect(() => {
    if (alerts.length === 0) {
      pushAlert("INFO", "Ground station initialised — awaiting telemetry", 0, "SYSTEM");
      pushAlert("INFO", "Simulation ready — press START MISSION or switch to LIVE", 0, "SYSTEM");
      pushSerial("INFO", "GCS", "Ground station initialised");
      pushSerial("INFO", "SIM", "Physics engine ready");
      pushSerial("INFO", "PRED", "Prediction engine ready");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    // State
    settings,
    setSettings,
    packets,
    visiblePackets,
    packetRevision,
    derivedKey,
    bufferCapacity: PACKET_BUFFER_CAPACITY,
    latest,
    alerts,
    clearAlerts,
    dismissAlert,
    isSim,
    setIsSim,
    simRunning,
    simSpeed,
    setSimSpeed,
    isLive,
    setIsLive,
    wsStatus,
    conn,
    cameraStatus,
    setCameraStatus,
    stale,
    packetRate,
    timeSinceLastPacket,
    packetLoss: packetStats.lossPct,
    packetStats,
    elapsedSec: elapsedRef.current,
    lastPacketAt,
    activeTab,
    setActiveTab,
    presentation,
    setPresentation,

    // Derived mission state
    phases,
    sensorHealth,
    ppmStats,
    windStats,
    sessionSummary,
    sourceLabel,

    // Playback
    playback,
    playbackError,
    loadRecording,
    startPlaybackFromPackets,
    stopPlayback,
    togglePlayback,
    seekPlayback,
    setPlaybackRate,
    restartPlayback,

    // Link
    serialStatus,
    serialDetail,
    baudRate,
    setBaudRate,
    connectSerial,
    disconnectSerial,
    reconnectLink,
    cameraVideo,
    setCameraVideo,
    cameraOffset,
    setCameraOffset,

    // Flight plan
    flightPlan,
    setFlightPlan,

    // Prediction
    prediction,

    // Serial monitor
    serialMessages,
    clearSerial,
    serialConnected,

    // Controls
    startMission,
    pauseMission,
    resetMission,
    sendCommand,
    clearPacketTable,
    ingestPacket,
  };
}
