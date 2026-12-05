import type { FxEnvelope } from "./envelope.js";
import { createReplayReader, type ReplayReader, type StoredObservationEvent, type TxRunner } from "./replayStore.js";

// Phase 3.4-S2 downstream publication and the reference subscribing consumer.
// Authorized by docs/PHASE3_34S2_AUTHORIZATION.md §2.4, §2.5.
//
// Publication is IN-PROCESS: a function call, with no socket, broker, HTTP hop,
// credential or egress, and it is not wired into the running service. AD-3's
// transport mechanism (H-1 to H-6) is not chosen here.
//
// The cursor advances only after EVERY subscriber reports the window durable,
// so a failing subscriber leaves the position where it was and the window is
// redelivered on the next pass: at-least-once with an idempotent effect, never
// exactly-once (3.4-S1 §10.4). Browsers never replay (AD-2 R-10) and are not
// subscribers.
//
// Provenance separation (AD-2 R-14, AD-4 §3.2): a subscriber declares the
// classes it accepts and never sees another. Since 3.4-S4 Part B the class is a
// stored column, so the reader's window is narrowed **in SQL** to the union of
// the subscribers' classes, on the ("provenanceClass", "commitXid", "seq")
// index. The per-subscriber filter below still applies, because a publisher with
// subscribers of different classes reads the union and then splits it.

export type ProvenanceClass = FxEnvelope["provenance_class"];

export interface Subscriber {
  id: string;
  /** The provenance classes this subscriber accepts. Omitted means all of them. */
  accepts?: readonly ProvenanceClass[];
  /** Must return only once the rows are durable on the subscriber's side. */
  deliver(rows: readonly StoredObservationEvent[]): Promise<void>;
}

export type PublishPass =
  | { kind: "published"; rows: number; advanced: boolean; failed: string[] }
  | { kind: "empty" | "busy" }
  | { kind: "outside_window"; oldestUndeliveredAt: Date | null };

export interface PublishCounters {
  passes: number;
  published: number;
  advanced: number;
  redelivered: number;
  subscriberFailures: number;
  byProvenance: Record<string, number>;
}

export interface Publisher {
  /** One replay pass, delivered to every subscriber. */
  runOnce(): Promise<PublishPass>;
  counters(): PublishCounters;
  reader: ReplayReader;
}

/** The stored envelope's provenance class; unreadable envelopes are not classified. */
export function provenanceOf(row: StoredObservationEvent): ProvenanceClass | undefined {
  const envelope = row.envelope as { provenance_class?: unknown } | null;
  const value = envelope === null || typeof envelope !== "object" ? undefined : envelope.provenance_class;
  return typeof value === "string" ? (value as ProvenanceClass) : undefined;
}

export interface PublisherOptions {
  consumerId: string;
  subscribers: readonly Subscriber[];
  /** Injected clock, for the replay window only. Never a source of a timestamp. */
  now?: () => number;
  windowMs?: number;
}

export function createPublisher(db: TxRunner, options: PublisherOptions): Publisher {
  // The union of what any subscriber accepts. Undefined when any subscriber
  // takes every class, which is the only case that must read all of them.
  // Phase 3.3-L S2: `undefined` -- a subscriber that names no class -- is no
  // longer "every class", because no connection may read every class any more
  // (AD11-D5). It is **the family this connection may read**, which for
  // `cbdc_app` is the synthetic one, and the privilege is what decides it, not
  // this line: an observed subscriber must name its classes and run on the
  // observed reader's connection.
  const named = options.subscribers.flatMap((s) => [...(s.accepts ?? [])]);
  const accepted = named.length === 0 ? undefined : [...new Set(named)];
  const reader = createReplayReader(db, {
    consumerId: options.consumerId,
    now: options.now,
    windowMs: options.windowMs,
    provenance: accepted,
  });
  const counters: PublishCounters = {
    passes: 0,
    published: 0,
    advanced: 0,
    redelivered: 0,
    subscriberFailures: 0,
    byProvenance: {},
  };
  let lastPosition: string | undefined;

  return {
    reader,

    async runOnce(): Promise<PublishPass> {
      counters.passes += 1;
      const pass = await reader.read();
      if (pass.kind === "busy") return { kind: "busy" };
      if (pass.kind === "outside_window") {
        return { kind: "outside_window", oldestUndeliveredAt: pass.oldestUndeliveredAt };
      }
      if (pass.kind === "empty") {
        await reader.commitPosition(pass.position, pass.nextPosition);
        return { kind: "empty" };
      }

      if (lastPosition === pass.position && counters.published > 0) counters.redelivered += pass.rows.length;
      lastPosition = pass.position;
      for (const row of pass.rows) {
        const cls = provenanceOf(row) ?? "unknown";
        counters.byProvenance[cls] = (counters.byProvenance[cls] ?? 0) + 1;
      }

      const failed: string[] = [];
      for (const subscriber of options.subscribers) {
        const rows =
          subscriber.accepts === undefined
            ? pass.rows
            : pass.rows.filter((row) => {
                const cls = provenanceOf(row);
                return cls !== undefined && subscriber.accepts!.includes(cls);
              });
        try {
          await subscriber.deliver(rows);
        } catch {
          // No payload in logs (AD-1 §3.4): the id and the count are enough.
          failed.push(subscriber.id);
          counters.subscriberFailures += 1;
        }
      }
      counters.published += pass.rows.length;

      // Gap-safety: the position moves only once every subscriber is durable.
      let advanced = false;
      if (failed.length === 0) {
        advanced = await reader.commitPosition(pass.position, pass.nextPosition);
        if (advanced) counters.advanced += 1;
      }
      return { kind: "published", rows: pass.rows.length, advanced, failed };
    },

    counters() {
      return { ...counters, byProvenance: { ...counters.byProvenance } };
    },
  };
}

export interface ConsumerState {
  /** The subject's current value, by `source_timestamp` — not by replay order. */
  current(subject: string): StoredObservationEvent | undefined;
  /** Distinct `event_id`s this consumer has applied. */
  applied(): number;
  counters(): Record<string, number>;
}

/**
 * The reference subscribing consumer: idempotent by `event_id`, so a
 * redelivered window has no second effect, and its current value follows
 * `source_timestamp` (AD-2 R-4), never the replay order. Its state is its own,
 * so an observed-only and a synthetic-only consumer never share a map (R-14).
 */
export function createSubscribingConsumer(
  id: string,
  accepts?: readonly ProvenanceClass[],
): Subscriber & ConsumerState {
  const seen = new Set<string>();
  const currents = new Map<string, StoredObservationEvent>();
  const counts = new Map<string, number>();
  const count = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);

  return {
    id,
    accepts,
    async deliver(rows) {
      for (const row of rows) {
        if (seen.has(row.eventId)) {
          count("redelivered");
          continue;
        }
        seen.add(row.eventId);
        count(`applied.${provenanceOf(row) ?? "unknown"}`);
        const held = currents.get(row.subject);
        const ms = row.sourceTimestamp?.getTime();
        if (ms === undefined) {
          count("no_source_timestamp");
          continue;
        }
        const heldMs = held?.sourceTimestamp?.getTime();
        if (heldMs === undefined || ms > heldMs) currents.set(row.subject, row);
        else count("not_current");
      }
    },
    current: (subject) => currents.get(subject),
    applied: () => seen.size,
    counters: () => Object.fromEntries(counts),
  };
}
