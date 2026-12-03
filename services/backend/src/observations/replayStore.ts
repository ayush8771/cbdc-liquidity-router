// Phase 3.4-S1: durable observation events (P-2) and gap-safe consumer replay.
// Authorized by docs/PHASE3_34S_AUTHORIZATION.md v1.0; AD2-D8 = AD11-D14 is the
// in-flight transaction snapshot. Synthetic-only, private environment, no
// provider, transport or network. This module is NOT wired into the D-24
// observation path: that path stays in-memory and unchanged (src/observations/store.ts).
//
// Gap-safety: a replay pass admits only rows whose inserting transaction had
// already committed when the pass's snapshot was taken, by comparing the row's
// `commitXid` against `pg_snapshot_xmin(pg_current_snapshot())`. xmin is the
// oldest XID still in flight, so a committed row whose lower-XID neighbour is
// still open is withheld too, and both arrive in the same later pass.
//
// Delivery is at-least-once with an idempotent effect, never exactly-once: a
// crash between delivery and position persistence redelivers that window
// (authorization §10.4).

export const REPLAY_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The subset of PrismaClient this module uses, so tests can pass a client or a transaction. */
export interface RawSql {
  $queryRawUnsafe<T = unknown>(sql: string, ...values: unknown[]): Promise<T[]>;
  $executeRawUnsafe(sql: string, ...values: unknown[]): Promise<number>;
}

export interface TxRunner extends RawSql {
  $transaction<T>(fn: (tx: RawSql) => Promise<T>, options?: { isolationLevel?: string }): Promise<T>;
}

export interface NewObservationEvent {
  eventId: string;
  subject: string;
  sourceId: string;
  /** Hash of the immutable content; the general conflict rule compares it. */
  payloadHash: string;
  sourceTimestamp: Date | null;
  envelope: unknown;
  /**
   * AD-4 §3.2's class, stored in its own column since 3.4-S4 Part B so an
   * observed-only window is selected in SQL (AD-2 R-14). Defaults to
   * "synthetic", which is the only class the validator accepts today.
   */
  provenanceClass?: string;
}

export interface StoredObservationEvent extends NewObservationEvent {
  seq: bigint;
  commitXid: string;
  insertedAt: Date;
}

/**
 * Which rule decides a same-`event_id` collision. Both are kept, per path
 * (AD5-Q11(a), owner decision P-4): the registry-selected adapter path treats
 * one `event_id` as one event, and the general path compares the payload hash.
 */
export type ConflictRule = "payload_hash" | "event_id";

export type PersistResult =
  | { kind: "stored"; seq: bigint }
  | { kind: "duplicate" }
  | { kind: "conflict" };

/**
 * Persists one accepted event, idempotently by `event_id` (AD-3 H-2(a)). The
 * first row for an `event_id` is kept and never overwritten; a second arrival
 * is a duplicate, or — under the payload-hash rule and different immutable
 * content — a conflict. Independent of any in-memory dedup window.
 */
export async function persistEvent(
  sql: RawSql,
  event: NewObservationEvent,
  conflictRule: ConflictRule = "payload_hash",
): Promise<PersistResult> {
  const inserted = await sql.$queryRawUnsafe<{ seq: bigint }>(
    `INSERT INTO "ObservationEvent"
       ("eventId", "subject", "sourceId", "payloadHash", "sourceTimestamp", "envelope", "provenanceClass")
     VALUES ($1::uuid, $2, $3, $4, $5::timestamptz, $6::jsonb, $7)
     ON CONFLICT ("eventId") DO NOTHING
     RETURNING "seq"`,
    event.eventId,
    event.subject,
    event.sourceId,
    event.payloadHash,
    event.sourceTimestamp,
    JSON.stringify(event.envelope),
    event.provenanceClass ?? "synthetic",
  );
  const row = inserted[0];
  if (row !== undefined) return { kind: "stored", seq: row.seq };
  if (conflictRule === "event_id") return { kind: "duplicate" };

  const existing = await sql.$queryRawUnsafe<{ payloadHash: string }>(
    `SELECT "payloadHash" FROM "ObservationEvent" WHERE "eventId" = $1::uuid`,
    event.eventId,
  );
  return existing[0]?.payloadHash === event.payloadHash ? { kind: "duplicate" } : { kind: "conflict" };
}

export type ReplayPass =
  | { kind: "delivered"; rows: StoredObservationEvent[]; position: string; nextPosition: string }
  | { kind: "empty"; position: string; nextPosition: string }
  | { kind: "outside_window"; position: string; oldestUndeliveredAt: Date | null }
  | { kind: "busy" };

export interface ReplayCounters {
  passes: number;
  delivered: number;
  outsideWindow: number;
  busy: number;
  cursorConflicts: number;
  /** Passes whose watermark did not advance although undelivered rows existed. */
  watermarkStalls: number;
  lastStallAgeMs: number;
}

export interface ReplayReaderOptions {
  consumerId: string;
  /**
   * The provenance classes this reader's window may contain. Omitted reads
   * every class. Applied in SQL, on the ("provenanceClass", "commitXid", "seq")
   * index — not filtered after the rows are read (AD-2 R-14; 3.4-S4 Part B).
   */
  provenance?: readonly string[];
  /** Injected clock, for the window boundary only. Never a source of an envelope timestamp. */
  now?: () => number;
  windowMs?: number;
}

export interface ReplayReader {
  /** Creates the durable position at the current watermark, if it does not exist. */
  register(): Promise<void>;
  /** Reads one gap-safe window. Does not advance the position. */
  read(): Promise<ReplayPass>;
  /**
   * Advances the position by compare-and-set. `false` means another pass moved
   * it: the caller must not retry or force the value. Call only once the
   * delivered window is durable downstream.
   */
  commitPosition(expected: string, next: string): Promise<boolean>;
  counters(): ReplayCounters;
}

export function createReplayReader(db: TxRunner, options: ReplayReaderOptions): ReplayReader {
  const { consumerId } = options;
  const now = options.now ?? (() => Date.now());
  const windowMs = options.windowMs ?? REPLAY_WINDOW_MS;
  const provenance = options.provenance;
  // The same predicate is used for the oldest-undelivered probe and the row
  // scan, or a withheld class would look like an expired window.
  const classFilter = provenance === undefined ? "" : ` AND "provenanceClass" = ANY($2)`;
  const counters: ReplayCounters = {
    passes: 0,
    delivered: 0,
    outsideWindow: 0,
    busy: 0,
    cursorConflicts: 0,
    watermarkStalls: 0,
    lastStallAgeMs: 0,
  };

  return {
    async register() {
      await db.$executeRawUnsafe(
        `INSERT INTO "ObservationConsumerPosition" ("consumerId", "positionXid")
         VALUES ($1, pg_snapshot_xmin(pg_current_snapshot()))
         ON CONFLICT ("consumerId") DO NOTHING`,
        consumerId,
      );
    },

    async read(): Promise<ReplayPass> {
      counters.passes += 1;
      // One REPEATABLE READ snapshot for the watermark, the window check and the
      // rows, so no row can commit between computing xmin and scanning.
      // FOR UPDATE NOWAIT keeps two concurrent passes for one consumer from
      // reading the same window; the compare-and-set in commitPosition is what
      // actually guarantees the cursor cannot move backwards or skip.
      let pass: ReplayPass;
      try {
        pass = await db.$transaction(
          async (tx) => {
            const cursor = await tx.$queryRawUnsafe<{ positionXid: string; updatedAt: Date }>(
              `SELECT "positionXid"::text AS "positionXid", "updatedAt"
                 FROM "ObservationConsumerPosition"
                WHERE "consumerId" = $1
                  FOR UPDATE NOWAIT`,
              consumerId,
            );
            if (cursor[0] === undefined) throw new Error(`unknown consumer ${consumerId}`);
            const position = cursor[0].positionXid;
            const cursorAgeMs = now() - cursor[0].updatedAt.getTime();

            const [watermark] = await tx.$queryRawUnsafe<{ safeXid: string }>(
              `SELECT pg_snapshot_xmin(pg_current_snapshot())::text AS "safeXid"`,
            );

            const [oldestRow] = await tx.$queryRawUnsafe<{ oldest: Date | null }>(
              `SELECT min("insertedAt") AS oldest
                 FROM "ObservationEvent"
                WHERE "commitXid" >= $1::xid8${classFilter}`,
              ...(provenance === undefined ? [position] : [position, provenance]),
            );
            const safeXid = watermark!.safeXid;
            const oldest = oldestRow!.oldest;

            // Two independent expiry triggers, both on stored values against the
            // injected clock (authorization §10.1): an undelivered row older than
            // the window, or a position that has itself not moved within the
            // window — which is the case that survives retention deleting the rows.
            const rowExpired = oldest !== null && now() - oldest.getTime() > windowMs;
            if (rowExpired || cursorAgeMs > windowMs) {
              return { kind: "outside_window", position, oldestUndeliveredAt: oldest } as ReplayPass;
            }

            const rows = await tx.$queryRawUnsafe<StoredObservationEvent & { commitXid: string }>(
              `SELECT "seq", "commitXid"::text AS "commitXid", "eventId", "subject", "sourceId",
                      "payloadHash", "sourceTimestamp", "insertedAt", "envelope", "provenanceClass"
                 FROM "ObservationEvent"
                WHERE "commitXid" >= $1::xid8 AND "commitXid" < $2::xid8${
                  provenance === undefined ? "" : ` AND "provenanceClass" = ANY($3)`}
                ORDER BY "subject", "commitXid", "seq"`,
              ...(provenance === undefined ? [position, safeXid] : [position, safeXid, provenance]),
            );
            if (rows.length === 0) {
              if (oldest !== null) {
                counters.watermarkStalls += 1;
                counters.lastStallAgeMs = now() - oldest.getTime();
              }
              return { kind: "empty", position, nextPosition: safeXid } as ReplayPass;
            }
            return { kind: "delivered", rows, position, nextPosition: safeXid } as ReplayPass;
          },
          { isolationLevel: "RepeatableRead" },
        );
      } catch (error) {
        // 55P03 lock_not_available: another pass for this consumer holds the
        // cursor. The driver reports it in `meta.code` or in the message, not in
        // its own `code`, so all three are checked.
        const detail = error as { code?: string; message?: string; meta?: { code?: string } };
        const text = `${detail.code ?? ""} ${detail.meta?.code ?? ""} ${detail.message ?? ""}`;
        if (text.includes("55P03") || text.includes("could not obtain lock")) {
          counters.busy += 1;
          return { kind: "busy" };
        }
        throw error;
      }
      if (pass.kind === "delivered") counters.delivered += pass.rows.length;
      if (pass.kind === "outside_window") counters.outsideWindow += 1;
      return pass;
    },

    async commitPosition(expected: string, next: string): Promise<boolean> {
      const updated = await db.$executeRawUnsafe(
        `UPDATE "ObservationConsumerPosition"
            SET "positionXid" = $1::xid8, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "consumerId" = $2 AND "positionXid" = $3::xid8`,
        next,
        consumerId,
        expected,
      );
      if (updated === 0) counters.cursorConflicts += 1;
      return updated === 1;
    },

    counters() {
      return { ...counters };
    },
  };
}

// ---------------------------------------------------------------------------
// Phase 3.4-S4 Part A: the durable handoff cursor.
//
// The producer's opaque spool position, persisted **after** the events up to it
// are committed in P-2 and **only** then (AD-3 H-5), by compare-and-set on the
// previous value. A crash between the commit and the cursor write redelivers
// that page, which `event_id` idempotency absorbs; a cursor that moved first
// would skip events, which is the loss this slice refuses.

export interface HandoffCursorState {
  position: number;
  instanceId: string;
}

export interface HandoffCursor {
  /** The stored position, or 0 with no row yet. */
  load(): Promise<HandoffCursorState>;
  /**
   * Advances by compare-and-set. `false` means the stored value is no longer
   * `expected`: another worker moved it, and the caller must not force it.
   */
  commit(expected: number, next: number, instanceId: string): Promise<boolean>;
}

export function createHandoffCursor(sql: RawSql, sourceId: string): HandoffCursor {
  return {
    async load(): Promise<HandoffCursorState> {
      const rows = await sql.$queryRawUnsafe<{ position: bigint; instanceId: string }>(
        `SELECT "position", "instanceId" FROM "ObservationHandoffCursor" WHERE "sourceId" = $1`,
        sourceId,
      );
      const row = rows[0];
      return row === undefined
        ? { position: 0, instanceId: "" }
        : { position: Number(row.position), instanceId: row.instanceId };
    },

    async commit(expected: number, next: number, instanceId: string): Promise<boolean> {
      if (expected === 0) {
        // First write for this source. ON CONFLICT DO UPDATE keeps the
        // compare-and-set semantics when two workers start together.
        const inserted = await sql.$executeRawUnsafe(
          `INSERT INTO "ObservationHandoffCursor" ("sourceId", "position", "instanceId")
           VALUES ($1, $2, $3)
           ON CONFLICT ("sourceId") DO UPDATE
              SET "position" = $2, "instanceId" = $3, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "ObservationHandoffCursor"."position" = 0`,
          sourceId,
          next,
          instanceId,
        );
        return inserted === 1;
      }
      const updated = await sql.$executeRawUnsafe(
        `UPDATE "ObservationHandoffCursor"
            SET "position" = $2, "instanceId" = $3, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "sourceId" = $1 AND "position" = $4`,
        sourceId,
        next,
        instanceId,
        expected,
      );
      return updated === 1;
    },
  };
}
