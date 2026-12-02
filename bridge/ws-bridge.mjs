#!/usr/bin/env node
/**
 * CanSat ground-station bridge — dependency-free.
 *
 *   Serial / radio receiver  →  stdin lines  →  WebSocket  →  GCS
 *
 * Reads newline-delimited telemetry from stdin and rebroadcasts each line to
 * every connected browser as a WebSocket text frame. Lines may be JSON objects,
 * JSON arrays, or `key=value` telemetry (the dashboard parses all three).
 *
 * Usage:
 *   node bridge/ws-bridge.mjs --port 8080
 *   cat /dev/ttyUSB0 | node bridge/ws-bridge.mjs --port 8080
 *   node bridge/ws-bridge.mjs --port 8080 --replay flight.jsonl --rate 5
 *
 * Options:
 *   --port      TCP port (default 8080)
 *   --host      bind address (default 0.0.0.0)
 *   --path      accepted WebSocket path (default /telemetry, "/" always works)
 *   --buffer N  replay the last N lines to newly connected clients (default 0)
 *   --replay F  replay a newline-delimited file at --rate lines/second
 *   --rate R    replay rate in Hz (default 5)
 *
 * Health check: GET /health returns JSON with client count and counters.
 */
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};

const PORT = Number(opt("port", process.env.PORT ?? 8080));
const HOST = opt("host", process.env.HOST ?? "0.0.0.0");
const PATH = opt("path", "/telemetry");
const BUFFER = Number(opt("buffer", 0));
const REPLAY = opt("replay", null);
const RATE = Math.max(0.1, Number(opt("rate", 5)));

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const clients = new Set();
const history = [];
let linesIn = 0;
let linesOut = 0;
let bytesIn = 0;
const startedAt = Date.now();

function encodeFrame(text, opcode = 0x1) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function broadcast(line) {
  if (BUFFER > 0) {
    history.push(line);
    if (history.length > BUFFER) history.shift();
  }
  for (const socket of clients) {
    if (socket.destroyed) {
      clients.delete(socket);
      continue;
    }
    try {
      socket.write(encodeFrame(line));
      linesOut++;
    } catch {
      clients.delete(socket);
    }
  }
}

const server = createServer((req, res) => {
  if (req.url?.startsWith("/health")) {
    res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
    res.end(
      JSON.stringify({
        status: "ok",
        clients: clients.size,
        path: PATH,
        linesIn,
        linesOut,
        bytesIn,
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      }),
    );
    return;
  }
  res.writeHead(200, { "content-type": "text/plain" });
  res.end(
    `CanSat telemetry bridge\n\nWebSocket: ws://<host>:${PORT}${PATH}\nHealth:    http://<host>:${PORT}/health\n\n` +
      `Pipe newline-delimited telemetry into stdin:\n  cat /dev/ttyUSB0 | node bridge/ws-bridge.mjs --port ${PORT}\n`,
  );
});

server.on("upgrade", (req, socket) => {
  const url = req.url ?? "/";
  if (!url.startsWith(PATH) && url !== "/") {
    socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  const key = req.headers["sec-websocket-key"];
  if (typeof key !== "string") {
    socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  const accept = createHash("sha1").update(key + WS_GUID).digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n` +
      "\r\n",
  );
  socket.setNoDelay(true);
  clients.add(socket);
  log(`client connected (${clients.size} total) from ${req.socket.remoteAddress ?? "?"}`);

  for (const line of history) {
    try {
      socket.write(encodeFrame(line));
    } catch {
      break;
    }
  }

  socket.on("data", (buf) => {
    if (buf.length === 0) return;
    const opcode = buf[0] & 0x0f;
    if (opcode === 0x8) {
      clients.delete(socket);
      socket.end();
    } else if (opcode === 0x9) {
      try {
        socket.write(encodeFrame("", 0xa));
      } catch {
        /* ignore */
      }
    }
    // Client → server telemetry is intentionally ignored; commands are not
    // forwarded to the radio so a browser cannot inject uplink frames.
  });

  const drop = () => {
    clients.delete(socket);
    log(`client disconnected (${clients.size} total)`);
  };
  socket.on("close", drop);
  socket.on("error", drop);
});

function log(msg) {
  const ts = new Date().toISOString().slice(11, 19);
  process.stderr.write(`[${ts}] ${msg}\n`);
}

// ── stdin ───────────────────────────────────────────────
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  linesIn++;
  bytesIn += Buffer.byteLength(trimmed);
  broadcast(trimmed);
});

// ── optional replay ─────────────────────────────────────
if (REPLAY) {
  const interval = Math.max(20, 1000 / RATE);
  const stream = createReadStream(REPLAY, { encoding: "utf8" });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  const queue = [];
  lines.on("line", (line) => {
    if (line.trim()) queue.push(line.trim());
  });
  lines.on("close", () => log(`replay loaded: ${queue.length} lines at ${RATE} Hz`));
  let idx = 0;
  const timer = setInterval(() => {
    if (idx >= queue.length) {
      if (queue.length > 0) log("replay complete — waiting for stdin");
      clearInterval(timer);
      return;
    }
    linesIn++;
    broadcast(queue[idx++]);
  }, interval);
}

server.listen(PORT, HOST, () => {
  log(`CanSat telemetry bridge listening on ws://${HOST}:${PORT}${PATH}`);
  log(`health: http://127.0.0.1:${PORT}/health`);
  if (process.stdin.isTTY) log("stdin is a TTY — pipe telemetry in, e.g. cat /dev/ttyUSB0 | node bridge/ws-bridge.mjs");
});

const shutdown = () => {
  log("shutting down");
  for (const socket of clients) socket.destroy();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.stdin.on("end", () => log("stdin closed — bridge still serving connected clients"));
