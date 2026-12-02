import type { TelemetryPacket } from "@/types/telemetry";

/**
 * Ceiling on live telemetry history held in memory.
 *
 * 1,000,000 packets at 10 Hz is 27.8 hours of telemetry; at 200 Hz (5 ms) it is
 * 83 minutes. The ceiling is about memory, not time: measured on V8, one packet
 * costs roughly 440 bytes, so a full buffer is on the order of 400+ MB and wants
 * a desktop-class browser.
 */
export const PACKET_BUFFER_CAPACITY = 1_000_000;

/**
 * How many oldest packets are dropped in one go once the ceiling is crossed.
 * Trimming in a chunk keeps the amortised cost near zero: a full copy happens
 * once per 100k packets instead of once per packet.
 */
export const PACKET_BUFFER_TRIM_CHUNK = 100_000;

/**
 * Append a packet, copying only when the ceiling is crossed.
 *
 * The input array is mutated in place and returned as-is while there is room,
 * so ingesting a packet is O(1). Callers that hold a React state array must
 * publish a revision counter alongside it: the array identity does not change
 * between trims, so identity alone cannot signal an update.
 */
export function appendToBuffer(
  buf: TelemetryPacket[],
  pkt: TelemetryPacket,
): TelemetryPacket[] {
  buf.push(pkt);
  if (buf.length > PACKET_BUFFER_CAPACITY) {
    const keep = PACKET_BUFFER_CAPACITY - PACKET_BUFFER_TRIM_CHUNK;
    return buf.slice(buf.length - keep);
  }
  return buf;
}

/** Smallest value, without spreading the array into the argument list. */
export function minOf(values: number[]): number {
  let m = values[0] ?? 0;
  for (let i = 1; i < values.length; i++) if (values[i] < m) m = values[i];
  return m;
}

/** Largest value, without spreading the array into the argument list. */
export function maxOf(values: number[]): number {
  let m = values[0] ?? 0;
  for (let i = 1; i < values.length; i++) if (values[i] > m) m = values[i];
  return m;
}

/** Compact, locale-stable rendering of the capacity for UI labels. */
export function formatBufferCapacity(capacity: number = PACKET_BUFFER_CAPACITY): string {
  return capacity.toLocaleString("en-US");
}
