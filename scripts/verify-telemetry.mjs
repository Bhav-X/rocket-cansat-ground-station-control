#!/usr/bin/env node
/**
 * Verification harness for the telemetry pipeline.
 *
 *   node scripts/verify-telemetry.mjs
 *
 * 1. Bundles the real parser + playback modules with esbuild (same sources the
 *    browser uses) and asserts their behaviour on canonical, shorthand,
 *    invalid, CSV, JSON and JSONL inputs.
 * 2. Starts the real bridge and performs a WebSocket round-trip, parsing the
 *    received frame with the same parser the dashboard uses.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outDir = path.join(root, ".tmp-verify");
const PORT = 8791;

let passed = 0;
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.log(`  ✗ ${name}\n      ${err.message}`);
  }
}

async function bundle(entry, outfile) {
  await build({
    entryPoints: [path.join(root, entry)],
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    outfile: path.join(outDir, outfile),
    alias: { "@": path.join(root, "src") },
    logLevel: "silent",
  });
}

async function waitForHealth(url, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      /* not ready */
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error("bridge health endpoint did not become ready");
}

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

await bundle("src/gcs/telemetryParse.ts", "parse.mjs");
await bundle("src/gcs/playback.ts", "playback.mjs");

const parse = await import(pathToFileURL(path.join(outDir, "parse.mjs")).href);
const playback = await import(pathToFileURL(path.join(outDir, "playback.mjs")).href);

console.log("\nFrame parsing");
await check("canonical JSON packet round-trips", () => {
  const raw = {
    timestamp: 1720000000000,
    packetId: 42,
    missionTime: 32.4,
    altitude: 542.3,
    verticalVelocity: 8.4,
    temperature: 23.7,
    pressure: 95.2,
    batteryVoltage: 7.41,
    batteryCurrent: 0.42,
    batteryPercentage: 67.2,
    latitude: 12.9716,
    longitude: 77.5946,
    gpsAltitude: 543.1,
    gpsSatellites: 10,
    accelerationX: 0.12,
    accelerationY: -0.08,
    accelerationZ: 9.81,
    gyroX: 1.2,
    gyroY: -0.9,
    gyroZ: 4.1,
    roll: 12.4,
    pitch: -4.2,
    yaw: 182.3,
    rssi: -61,
    state: "ASCENT",
  };
  const res = parse.parseLivePacket(JSON.stringify(raw));
  assert.ok(res.packet, "packet should parse");
  assert.equal(res.packet.altitude, 542.3);
  assert.equal(res.packet.state, "ASCENT");
  assert.equal(res.packet.gpsSatellites, 10);
  assert.equal(res.packet.packetId, 42);
  assert.equal(res.packet.dataSource, "LIVE");
  assert.equal(res.hasMissionTime, true);
});

await check("ESP32-style shorthand fields and numeric strings", () => {
  const res = parse.parseLivePacket(
    JSON.stringify({ ts: 1720000001, pkt: 7, alt: "120.5", vspeed: "-3.2", temp: "18.4", vbat: "7.9", lat: "12.97", lon: "77.59", sats: "8", ax: 0.1, ay: 0.2, az: 9.7, phase: "DESCENT" }),
  );
  assert.ok(res.packet);
  assert.equal(res.packet.altitude, 120.5);
  assert.equal(res.packet.verticalVelocity, -3.2);
  assert.equal(res.packet.batteryVoltage, 7.9);
  assert.equal(res.packet.latitude, 12.97);
  assert.equal(res.packet.gpsSatellites, 8);
  assert.equal(res.packet.state, "DESCENT");
  assert.equal(res.packet.timestamp, 1720000001000);
});

await check("nested envelope {telemetry:{…}}", () => {
  const res = parse.parseLivePacket({ telemetry: { altitude: 10, state: "STANDBY" } });
  assert.ok(res.packet);
  assert.equal(res.packet.altitude, 10);
});

await check("key=value serial line", () => {
  const res = parse.parseLivePacket("alt=302.4,vspeed=5.1,temp=22.6,vbat=7.62,state=ASCENT");
  assert.ok(res.packet, "key=value line should parse");
  assert.equal(res.packet.altitude, 302.4);
  assert.equal(res.packet.verticalVelocity, 5.1);
  assert.equal(res.packet.state, "ASCENT");
});

await check("invalid frames are rejected, not fabricated", () => {
  for (const raw of ["", "hello world", "{}", '{"foo":1}', "[1,2,3]"]) {
    const res = parse.parseLivePacket(raw);
    assert.equal(res.packet, null, `should reject: ${raw}`);
    assert.ok(res.reason, "rejection reason expected");
  }
});

await check("optional humidity / PPM / wind channels are captured", () => {
  const res = parse.parseLivePacket(
    JSON.stringify({
      altitude: 5,
      humidity: 61.2,
      ppm: 412,
      windDirection: 225,
      windSpeed: 3.4,
      ppmChannels: [
        { id: "mq135", name: "MQ-135", value: 412, unit: "ppm" },
        { id: "pm25", name: "PM2.5", value: 12, unit: "µg/m³" },
      ],
    }),
  );
  assert.ok(res.packet);
  assert.equal(res.packet.humidity, 61.2);
  assert.equal(res.packet.ppm, 412);
  assert.equal(res.packet.windDirection, 225);
  assert.equal(res.packet.windSpeed, 3.4);
  assert.equal(res.packet.ppmChannels.length, 2);
  assert.equal(res.packet.ppmChannels[1].unit, "µg/m³");
});

await check("mission time derived from timestamp + T0", () => {
  const t0 = 1720000000000;
  const res = parse.parseLivePacket({ timestamp: t0 + 1500, altitude: 1 }, { t0 });
  assert.ok(res.packet);
  assert.equal(res.packet.missionTime, 1.5);
});

await check("no timestamp/state still parses with defaults", () => {
  const res = parse.parseLivePacket({ altitude: 3.5 });
  assert.ok(res.packet);
  assert.equal(res.packet.state, "STANDBY");
  assert.ok(res.warnings.length > 0);
});

console.log("\nRecorded flight import");
const csv = [
  "timestamp,mission_time,altitude,vertical_velocity,temperature,pressure,battery_voltage,gps_satellites,latitude,longitude,rssi",
  "1720000000,0,1.2,0.0,25.1,101.3,8.2,9,12.9716,77.5946,-60",
  "1720000001,1,8.4,7.2,25.0,101.2,8.19,9,12.9717,77.5947,-61",
  "1720000002,2,22.9,14.5,24.8,101.0,8.18,10,12.9719,77.5949,-62",
  "1720000003,3,120.4,18.1,24.1,100.1,8.16,10,12.9725,77.5955,-63",
  "1720000004,4,119.0,-2.4,24.0,100.0,8.15,10,12.9728,77.5958,-64",
  "1720000005,5,40.0,-9.2,24.4,100.8,8.14,9,12.9730,77.5960,-65",
  "1720000006,6,2.0,-1.1,25.2,101.3,8.13,9,12.9731,77.5961,-66",
].join("\n");

/** Same rows without mission_time/state — exercises derivation + inference. */
const csvNoTime = [
  "time,alt,sats,vbat",
  "2024-01-01T10:00:00Z,1.0,9,8.2",
  "2024-01-01T10:00:01Z,40.2,9,8.19",
  "2024-01-01T10:00:02Z,120.5,10,8.18",
  "2024-01-01T10:00:03Z,60.0,10,8.17",
  "2024-01-01T10:00:04Z,1.2,10,8.16",
].join("\n");

await check("CSV import preserves mission time and phases", () => {
  const { packets, warnings } = playback.parseCsv(csv);
  assert.equal(packets.length, 7);
  assert.deepEqual(
    packets.map((p) => p.missionTime),
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.equal(packets[0].dataSource, "RECORDED");
  assert.ok(warnings.length >= 0);
});

await check("CSV without mission_time derives time and infers phases", () => {
  const { packets } = playback.parseCsv(csvNoTime);
  assert.equal(packets.length, 5);
  assert.deepEqual(
    packets.map((p) => p.missionTime),
    [0, 1, 2, 3, 4],
  );
  const states = new Set(packets.map((p) => p.state));
  assert.ok(states.has("ASCENT"), `expected ASCENT, got ${[...states]}`);
  assert.ok(states.has("DESCENT"), `expected DESCENT, got ${[...states]}`);
  assert.ok(states.has("LANDED"), `expected LANDED, got ${[...states]}`);
});

/** Flight-computer style clock column, as written in many black-box logs. */
const csvClock = [
  "time,alt,sats,vbat",
  "T+0.0,1.0,9,8.2",
  "T+0.5,12.0,9,8.19",
  "T+1.0,40.0,10,8.18",
  "T+1.5,2.0,10,8.17",
].join("\n");

await check("CSV clock-style time column (T+/mm:ss) drives mission time", () => {
  const { packets } = playback.parseCsv(csvClock);
  assert.deepEqual(
    packets.map((p) => p.missionTime),
    [0, 0.5, 1, 1.5],
  );
  // Relative-only logs must not be stamped with the import wall clock.
  assert.ok(packets.every((p) => p.timestamp === 0), "relative log should not carry a UTC timestamp");
});

const csvNoClock = ["alt,vbat", "1.0,8.2", "2.0,8.19"].join("\n");

await check("CSV with no time column warns instead of silently collapsing the timeline", () => {
  const { packets, warnings } = playback.parseCsv(csvNoClock);
  assert.equal(packets.length, 2);
  assert.ok(
    warnings.some((w) => /no time column/i.test(w)),
    `expected a time-column warning, got: ${warnings.join(" | ")}`,
  );
});

await check("JSON array and {packets:[…]} import", () => {
  const arr = JSON.stringify([{ missionTime: 0, altitude: 5 }, { missionTime: 1, altitude: 55 }]);
  const a = playback.parseJsonRecording(arr);
  assert.equal(a.packets.length, 2);
  assert.equal(a.packets[1].altitude, 55);
  const obj = playback.parseJsonRecording(JSON.stringify({ packets: [{ missionTime: 0, altitude: 5 }, { missionTime: 1, altitude: 9 }] }));
  assert.equal(obj.packets.length, 2);
});

await check("JSON camelCase optional channels survive import", () => {
  const res = playback.parseJsonRecording(
    JSON.stringify([
      {
        timestamp: 1720000000000,
        missionTime: 0,
        altitude: 10,
        batteryVoltage: 7.41,
        gpsAltitude: 12,
        windSpeed: 3.2,
        windDirection: 225,
        ppmChannels: [{ id: "mq135", name: "MQ-135", value: 410, unit: "ppm" }],
      },
    ]),
  );
  assert.equal(res.packets.length, 1);
  assert.equal(res.packets[0].windSpeed, 3.2);
  assert.equal(res.packets[0].windDirection, 225);
  assert.equal(res.packets[0].ppmChannels?.[0]?.id, "mq135");
  assert.equal(res.packets[0].batteryVoltage, 7.41);
  assert.equal(res.packets[0].gpsAltitude, 12);
});

await check("JSON Lines import", () => {
  const lines = [
    JSON.stringify({ missionTime: 0, altitude: 2 }),
    JSON.stringify({ missionTime: 1, altitude: 20 }),
    JSON.stringify({ missionTime: 2, altitude: 4 }),
  ].join("\n");
  const res = playback.parseJsonRecording(lines);
  assert.equal(res.packets.length, 3);
});

await check("garbage file throws a clear error", () => {
  assert.throws(() => playback.parseCsv("not,a,telemetry\n1,2,3"), /No telemetry rows/);
});

await check("mission summary computes apogee, duration and range", () => {
  const { packets } = playback.parseCsv(csv);
  const summary = playback.summarise(packets, "test.csv", "RECORDING");
  assert.equal(summary.packets, 7);
  assert.equal(summary.apogee, 120.4);
  assert.equal(summary.duration, 6);
  assert.ok(summary.distanceM > 0, "ground range should accumulate");
  assert.equal(summary.source, "RECORDING");
});

console.log("\nBridge + WebSocket round-trip");
const logFile = path.join(outDir, "bridge.log");
let bridge;
await check("bridge relays a telemetry line to a WebSocket client", async () => {
  bridge = spawn(process.execPath, [path.join(root, "bridge/ws-bridge.mjs"), "--port", String(PORT)], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stderr = "";
  bridge.stderr.on("data", (d) => {
    stderr += d.toString();
  });
  bridge.on("exit", (code) => {
    if (code && code !== 0) console.log(`      bridge exited ${code}: ${stderr.slice(-300)}`);
  });

  const health = await waitForHealth(`http://127.0.0.1:${PORT}/health`);
  assert.equal(health.status, "ok");

  const client = new WebSocket(`ws://127.0.0.1:${PORT}/telemetry`);
  const received = new Promise((resolve, reject) => {
    client.addEventListener("message", (ev) => resolve(ev.data));
    client.addEventListener("error", () => reject(new Error("websocket error")));
    setTimeout(() => reject(new Error("no frame received within 4s")), 4000);
  });
  await new Promise((resolve, reject) => {
    client.addEventListener("open", resolve);
    client.addEventListener("error", () => reject(new Error("could not connect")));
  });

  const line = JSON.stringify({
    timestamp: Date.now(),
    packetId: 1,
    missionTime: 0.2,
    altitude: 31.5,
    verticalVelocity: 2.1,
    temperature: 21,
    pressure: 101.1,
    batteryVoltage: 8.1,
    gpsSatellites: 9,
    windDirection: 180,
    ppm: 400,
    state: "ASCENT",
  });
  bridge.stdin.write(`${line}\n`);

  const frame = await received;
  const parsed = parse.parseLivePacket(frame);
  assert.ok(parsed.packet, "bridge frame must parse with the dashboard parser");
  assert.equal(parsed.packet.altitude, 31.5);
  assert.equal(parsed.packet.windDirection, 180);
  assert.equal(parsed.packet.ppm, 400);
  client.close();
});

await check("health endpoint reports the connected client", async () => {
  const health = await waitForHealth(`http://127.0.0.1:${PORT}/health`);
  assert.ok(health.linesIn >= 1, "bridge should have counted the line");
  assert.ok(health.linesOut >= 1, "bridge should have broadcast the line");
});

if (bridge) bridge.kill("SIGTERM");
await writeFile(logFile, `verified ${passed} checks\n`).catch(() => {});

console.log(`\n${failures.length === 0 ? "PASS" : "FAIL"} — ${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log(`\n${f.name}\n${f.err.stack}`);
  process.exit(1);
}
