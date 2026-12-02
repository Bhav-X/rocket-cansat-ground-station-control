import type { TelemetryPacket } from "@/types/telemetry";

/**
 * Ceiling on live telemetry history held in memory.
 *
 * 100,000 packets is 8.3 minutes at 200 Hz, 33 minutes at 50 Hz and 2.8 hours at
 * 10 Hz — comfortably more than a two-stage flight, with headroom for a third
 * stage at lower sample rates. The ceiling exists to bound work, not just memory:
 * every whole-buffer fold (summary, phases, wind, PPM) walks the buffer, so a
 * 100k buffer keeps those folds inside a frame where 1M did not. A full buffer is
 * roughly 45 MB (about 440 bytes per packet on V8).
 */
export const PACKET_BUFFER_CAPACITY = 100_000;

/**
 * How many oldest packets are dropped in one go once the ceiling is crossed.
 * Trimming in a small chunk keeps the amortised cost near zero: one copy per 10k
 * packets instead of one per packet. The chunk must stay well below the ceiling —
 * trimming by the whole ceiling would leave an empty buffer.
 */
export const PACKET_BUFFER_TRIM_CHUNK = 10_000;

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
