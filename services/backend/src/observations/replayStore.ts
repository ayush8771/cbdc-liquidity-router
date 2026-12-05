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

// Phase 3.3-L S2 (owner approval M-1 to M-4, 5 December 2026): AD11-D5
// provenance isolation by privilege. `cbdc_app` reads the synthetic view and
// holds `SELECT ("seq")` on the base table for `RETURNING "seq"` alone;
// `cbdc_obs_reader_observed` reads the observed view and nothing else. **No
// read in this module names the base table any more** — the privilege, not a
// predicate, is what withholds the other family.
export const OBSERVED_VIEW = "ObservationEventObserved";
export const SYNTHETIC_VIEW = "ObservationEventSynthetic";
export const OBSERVED_CLASSES: readonly string[] = ["real", "derived"];

/** Which family a provenance class belongs to. Unknown classes are observed:
 *  the CHECK constraint admits four classes, and treating an unrecognized one
 *  as synthetic would route a real value to the wrong role. */
export function isObservedClass(provenanceClass: string): boolean {
  return OBSERVED_CLASSES.includes(provenanceClass);
}

/**
 * The view a replay reader must read, from the classes it asked for.
 *
 * `undefined` means "every class the connection may read", which under S2 is
 * the synthetic family for `cbdc_app` — the privilege decides, so the view is
 * named accordingly instead of pretending the base table is still readable.
 * **A request mixing the two families is refused**: no single role can serve
 * it, and silently serving half of it would under-deliver a replay window.
 */
export function viewForClasses(classes: readonly string[] | undefined): string {
  if (classes === undefined) return SYNTHETIC_VIEW;
  const observed = classes.filter(isObservedClass);
  if (observed.length === classes.length && classes.length > 0) return OBSERVED_VIEW;
  if (observed.length === 0) return SYNTHETIC_VIEW;
  throw new Error(
    "a replay reader cannot mix observed and synthetic provenance classes: they are read by " +
      "different roles under AD11-D5 isolation (3.3-L S2)",
  );
}

/**
 * The durable position key for a reader of `classes`, which is NOT simply the
 * consumer id (Phase 3.4-L).
 *
 * `ObservationConsumerPosition` is keyed on `consumerId` alone and carries no
 * family column, while the rows a pass can see are decided by the view its
 * privilege allows. So one cursor value would mean two different unread sets:
 * two readers sharing a consumer id on different views would advance one row,
 * and the first to commit would carry the other **past rows it never read** —
 * permanent loss, not the redelivery this module's at-least-once design
 * absorbs. Since 3.4-L the observed family can hold a position at all, so the
 * collision became reachable and the key makes it impossible instead.
 *
 * The synthetic family keeps the bare consumer id, so every position already
 * stored and every existing consumer is unchanged; only the observed family is
 * namespaced. Within ONE family a shared consumer id is the designed behaviour:
 * same view, same rows, redelivery at worst.
 */
export function positionKeyFor(consumerId: string, classes?: readonly string[]): string {
  return viewForClasses(classes) === OBSERVED_VIEW ? `${OBSERVED_VIEW}:${consumerId}` : consumerId;
}

/**
 * Looks up a stored event's payload hash **within its own provenance family**,
 * on the role authorized for that family (proposal §3).
 *
 * `undefined` means "not in this family". Because the caller only asks after an
 * `ON CONFLICT ("eventId") DO NOTHING` insert returned no row — which proves a
 * row with that `eventId` exists — `undefined` means the row is in the **other**
 * family, which is a conflict and never a duplicate.
 */
export type DuplicateLookup =
  (eventId: string, provenanceClass: string) => Promise<string | undefined>;

/** Reads one family's view for the hash. The view is the enforcement. */
async function hashFromView(sql: RawSql, view: string, eventId: string): Promise<string | undefined> {
  const rows = await sql.$queryRawUnsafe<{ payloadHash: string }>(
    `SELECT "payloadHash" FROM "${view}" WHERE "eventId" = $1::uuid`,
    eventId,
  );
  return rows[0]?.payloadHash;
}

/**
 * The lookup for a writer that can read the synthetic family only, which is
 * `cbdc_app`'s position. An observed event **fails closed**: without the
 * observed reader's connection there is no authorized way to classify it, and
 * guessing `duplicate` would hide a cross-provenance collision.
 */
export function syntheticOnlyLookup(sql: RawSql): DuplicateLookup {
  return async (eventId, provenanceClass) => {
    if (isObservedClass(provenanceClass)) {
      throw new Error(
        `no observed-family reader is configured: an event of class ${provenanceClass} cannot be ` +
          "classified without OBSERVED_READER_DATABASE_URL (3.3-L S2 §5 rule 2)",
      );
    }
    return hashFromView(sql, SYNTHETIC_VIEW, eventId);
  };
}

/**
 * The full lookup: each family on the role authorized for it. `observed` is the
 * read-only `cbdc_obs_reader_observed` connection.
 */
export function provenanceAwareLookup(app: RawSql, observed: RawSql): DuplicateLookup {
  return async (eventId, provenanceClass) =>
    isObservedClass(provenanceClass)
      ? hashFromView(observed, OBSERVED_VIEW, eventId)
      : hashFromView(app, SYNTHETIC_VIEW, eventId);
}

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
  lookup?: DuplicateLookup,
): Promise<PersistResult> {
  // 3.3-L S2: `ON CONFLICT DO NOTHING` carries **no inference clause**, and that
  // is a privilege consequence, not a style choice. PostgreSQL requires SELECT
  // on the columns named in a conflict target, so `ON CONFLICT ("eventId")`
  // needs SELECT ("eventId") on the base table — which the owner's ruling of
  // 5 December 2026 does not grant: base-table SELECT is ("seq") alone.
  // Target-less DO NOTHING ignores a violation of ANY unique index on the
  // table. The table has exactly two — `seq` (the primary key, always taken
  // from the sequence here, never supplied) and `eventId` — so in this path it
  // can only fire on `eventId`. `verify-db-roles.mjs` asserts that index set
  // live, so a third unique constraint added later fails the check instead of
  // silently widening what this statement swallows.
  const inserted = await sql.$queryRawUnsafe<{ seq: bigint }>(
    `INSERT INTO "ObservationEvent"
       ("eventId", "subject", "sourceId", "payloadHash", "sourceTimestamp", "envelope", "provenanceClass")
     VALUES ($1::uuid, $2, $3, $4, $5::timestamptz, $6::jsonb, $7)
     ON CONFLICT DO NOTHING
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

  // The insert conflicted, so a row with this `eventId` exists. **The lookup
  // runs before the `event_id` rule's answer, not after it** (3.3-L S2 §3): the
  // rule decides what a collision *within one family* means, and it must not
  // answer "duplicate" for a row that is in the other family.
  const find = lookup ?? syntheticOnlyLookup(sql);
  const existing = await find(event.eventId, event.provenanceClass ?? "synthetic");
  if (existing === undefined) return { kind: "conflict" };
  if (conflictRule === "event_id") return { kind: "duplicate" };
  return existing === event.payloadHash ? { kind: "duplicate" } : { kind: "conflict" };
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
  /** The row of `ObservationConsumerPosition` this reader owns (`positionKeyFor`). */
  positionKey: string;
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
  // 3.3-L S2: the family comes from the privilege, so the reads name the view.
  // The class filter is kept as well — it still narrows within a family (for
  // example `synthetic` without `assumed`) and keeps the index in play.
  const source = viewForClasses(provenance);
  // The durable row this reader owns. Never the bare consumer id for the
  // observed family: see positionKeyFor.
  const positionKey = positionKeyFor(consumerId, provenance);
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
    positionKey,

    async register() {
      await db.$executeRawUnsafe(
        `INSERT INTO "ObservationConsumerPosition" ("consumerId", "positionXid")
         VALUES ($1, pg_snapshot_xmin(pg_current_snapshot()))
         ON CONFLICT ("consumerId") DO NOTHING`,
        positionKey,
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
              positionKey,
            );
            if (cursor[0] === undefined) throw new Error(`unknown consumer ${consumerId}`);
            const position = cursor[0].positionXid;
            const cursorAgeMs = now() - cursor[0].updatedAt.getTime();

            const [watermark] = await tx.$queryRawUnsafe<{ safeXid: string }>(
              `SELECT pg_snapshot_xmin(pg_current_snapshot())::text AS "safeXid"`,
            );

            const [oldestRow] = await tx.$queryRawUnsafe<{ oldest: Date | null }>(
              `SELECT min("insertedAt") AS oldest
                 FROM "${source}"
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
                 FROM "${source}"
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
        positionKey,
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
