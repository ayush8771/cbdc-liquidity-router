// The Prisma-backed ReviewStore (AD-11 P-4, P-5, P-10).
//
// INSERT and SELECT only. There is no update and no delete anywhere in this
// file, and `cbdc_app` holds neither privilege on these three tables
// (infra/scripts/db-roles.sql), so append-only here is enforced by PRIVILEGE
// and not by convention — unlike `engineResponse`, whose append-only property
// AD-11 Part A §4.1 records as a code convention. `npm run db:roles:verify`
// asserts both halves against a live database.
//
// No statement in this file touches a Phase 2 table, and there is no foreign
// key from any of the three tables, so nothing here can block, delay or
// cascade a routing record's write (AD-6 §6.1, B-7).
//
// Nothing in this file, or anywhere in src/review/, writes to the knowledge
// layer. An approval is a P-5 row and a superseding event id; it is NOT a
// fact, and a knowledge-layer write is authorized nowhere: Gate 2 is APPROVED
// and authorizes NONE (its O-2; D-4).

import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  SecurityLogUnavailableError,
  type Decision,
  type KnowledgeRecord,
  type KnowledgeWrite,
  type QuarantineItem,
  type QuarantineReason,
  type QueueEntry,
  type ReviewSecurityEvent,
  type ReviewStore,
  type ReviewableEventType,
  type ReviewerIdentity,
} from "./port.js";

/** A Prisma client or an interactive transaction: both carry the models used here. */
type Runner = Pick<PrismaClient, "reviewRecord" | "reviewerIdentity" | "securityEvent">;

/**
 * Phase 3.6-L-partial S2 (M-8). The two provenance views on
 * `"QuarantinedEvent"`, named as raw SQL identifiers because `schema.prisma`
 * carries **no model** for either -- exactly as
 * `src/observations/replayStore.ts` names its own two views.
 *
 * Why raw SQL rather than a Prisma model: after the S2 migration `cbdc_app`
 * holds **no `SELECT` on the base table**, and a Prisma model method emits the
 * BASE TABLE name, so `findMany`/`findUnique` would fail with
 * `permission denied for table QuarantinedEvent`. Prisma's `views` preview
 * feature is deliberately not used: a preview feature on the isolation
 * boundary is a worse bet than raw SQL with a precedent in this repository.
 *
 * These are **read** statements only. Nothing in this file writes through raw
 * SQL, and the table stays append-only by privilege: `cbdc_app` holds
 * `INSERT` and no `UPDATE` or `DELETE`.
 */
export const QUARANTINE_SYNTHETIC_VIEW = "QuarantinedEventSynthetic";
export const QUARANTINE_OBSERVED_VIEW = "QuarantinedEventObserved";

/** Which provenance family a store instance reads. */
export type QuarantineFamily = "synthetic" | "observed";

export function quarantineViewFor(family: QuarantineFamily): string {
  return family === "observed" ? QUARANTINE_OBSERVED_VIEW : QUARANTINE_SYNTHETIC_VIEW;
}

/**
 * Phase 3.6-L-partial, critical finding 3: the schema half and the privilege
 * half of the S2 isolation are two separate steps, and **nothing enforced that
 * both had been taken.**
 *
 * The migration `20261206120000_phase36l_review_provenance_views` widens the
 * `provenanceClass` CHECK to admit `'real'`, and its own comment says the
 * privilege half "must be applied in the same step" -- but `prisma migrate
 * deploy` without `infra/scripts/db-roles.sql` leaves `cbdc_app` holding
 * `SELECT` on the base table while the database now accepts a real row. That
 * is a real row in an unisolated table, the failure every exit record since
 * 3.4-S has refused, reachable by forgetting one command.
 *
 * So the process asserts it, on the only connection that matters, at the only
 * moment that matters: before the real intake serves anything, `cbdc_app` must
 * be DENIED on the base table and on the observed view. Both denials are the
 * state `db-roles.sql` produces and `verify-db-roles.mjs` checks (R-Q3); either
 * one succeeding means the grants are not applied, and the process refuses to
 * start rather than admit a real row it cannot isolate.
 *
 * It is a read of two tables, not a privilege change: nothing here grants,
 * revokes, creates or alters anything.
 */
export class IsolationNotAppliedError extends Error {}

export async function assertObservedIsolation(prisma: RawReader): Promise<void> {
  for (const relation of ["QuarantinedEvent", QUARANTINE_OBSERVED_VIEW]) {
    let denied = false;
    try {
      await prisma.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM "${relation}" LIMIT 1`);
    } catch (error) {
      // Only a privilege refusal counts. Any other failure (no such relation,
      // no connection) is reported as itself rather than read as isolation.
      const code = (error as { code?: string }).code;
      const message = String((error as { message?: string }).message ?? error);
      denied = code === "42501" || /permission denied/i.test(message);
      if (!denied) throw error;
    }
    if (!denied) {
      throw new IsolationNotAppliedError(
        `the real review intake needs the S2 privilege half applied: this connection can ` +
          `read "${relation}", so infra/scripts/db-roles.sql has not been applied since the ` +
          `20261206120000_phase36l_review_provenance_views migration. Apply it as the owner ` +
          `with scripts/apply-db-roles.mjs, then verify with scripts/verify-db-roles.mjs ` +
          `BEFORE restarting (AD-8 §8.3.1).`,
      );
    }
  }
}

/**
 * How many bounded pages `queue()` will read before giving up on filling a
 * page. With the route's own maximum limit this bounds one request's work;
 * see the comment at the read for what a short page means.
 */
const QUEUE_PASS_CAP = 20;

/** The queue's columns, quoted, in the same order as `QueueRow` declares them. */
const QUEUE_COLUMNS =
  '"eventId", "eventType", "subject", "sourceId", "reason", "payloadHash", "insertedAt", "envelope"';

/** A Prisma client that can run the raw read statements M-8 needs. */
type RawReader = Pick<PrismaClient, "$queryRawUnsafe">;

/**
 * Writes one case (a) security event INSIDE the caller's transaction
 * (AD-10 §6 case (a); owner decision D-6, option (i), 4 December 2026).
 *
 * `createMany`, never `create`: Prisma compiles `create` to
 * INSERT … RETURNING every column, which needs SELECT, and SecurityEvent is
 * INSERT-ONLY for cbdc_app (AD-11 Part A §4). `create` would fail with
 * "permission denied for table SecurityEvent". The same constraint is recorded
 * at src/db/sessions.ts's call site and in infra/scripts/db-roles.sql.
 *
 * Unlike the fail-open logger in src/db/sessions.ts, a failure here is
 * RETHROWN as SecurityLogUnavailableError, so the enclosing transaction rolls
 * back and the mutation does not stand: AD-10 §6 states that the stdout
 * fallback is never sufficient evidence for case (a).
 */
async function writeSecurityEvent(tx: Runner, event: ReviewSecurityEvent): Promise<void> {
  try {
    await tx.securityEvent.createMany({
      data: {
        action: event.action,
        outcome: "success",
        userId: event.userId,
        requestId: event.requestId ?? null,
        detail: event.detail,
      },
    });
  } catch (error) {
    throw new SecurityLogUnavailableError(error);
  }
}

/** Named here because the migration and the tests both refer to them. */
export const REVIEW_DECISION_UNIQUE_INDEX = "ReviewRecord_quarantineEventId_key";
export const REVIEWER_ENROLMENT_UNIQUE_INDEX = "ReviewerIdentity_enrolment_key";


type QueueRow = {
  eventId: string;
  eventType: string;
  subject: string;
  sourceId: string;
  reason: string;
  payloadHash: string;
  insertedAt: Date;
  envelope: unknown;
};

function toEntry(row: QueueRow): QueueEntry {
  return {
    eventId: row.eventId,
    // The CHECK constraints hold both columns to their closed sets, so the
    // cast narrows a value the database has already restricted.
    eventType: row.eventType as ReviewableEventType,
    subject: row.subject,
    sourceId: row.sourceId,
    reason: row.reason as QuarantineReason,
    payloadHash: row.payloadHash,
    insertedAt: row.insertedAt,
    envelope: row.envelope,
  };
}

export function createPrismaReviewStore(
  prisma: PrismaClient,
  options: { readonly family?: QuarantineFamily; readonly reader?: RawReader } = {},
): ReviewStore {
  // The family this instance reads, and the connection it reads it on. The
  // default is the synthetic family on the writer's own connection, which is
  // every pre-S2 caller's behaviour unchanged. The OBSERVED family is readable
  // only by `cbdc_review_reader_observed`, so an observed store must be given
  // that connection as `reader`; the writer's role cannot read that view at
  // all, which `verify-db-roles.mjs` R-Q3 asserts live.
  const family: QuarantineFamily = options.family ?? "synthetic";
  const view = quarantineViewFor(family);
  const reader: RawReader = options.reader ?? prisma;
  return {
    family,
    async quarantine(item: QuarantineItem): Promise<boolean> {
      // createMany with skipDuplicates, and the returned count rather than a
      // caught error: a redelivery of the same event_id is a NORMAL outcome
      // (AD-4 §2 — a redelivery keeps its identity), and `create` would
      // compile to INSERT … RETURNING, needing privileges this role should not
      // need. The primary key is the only unique constraint on the table, so
      // `count === 0` can only be that redelivery.
      const { count } = await prisma.quarantinedEvent.createMany({
        data: {
          eventId: item.eventId,
          eventType: item.eventType,
          subject: item.subject,
          sourceId: item.sourceId,
          reason: item.reason,
          payloadHash: item.payloadHash,
          sourceTimestamp: item.sourceTimestamp,
          envelope: item.envelope as object,
          // Phase 3.6-L-partial S3: written explicitly rather than left to the
          // column default, because the default is 'synthetic' and a real item
          // must be stored as 'real' or it would land in the family cbdc_app
          // can read. The value comes from `validateIntake`, which sets it
          // only when every REAL_SOURCE literal matched and the caller enabled
          // the real source; the CHECK constraint still bounds it to
          // ('synthetic','real').
          provenanceClass: item.provenanceClass,
          submittedBy: item.submittedBy,
        },
        skipDuplicates: true,
      });
      return count === 1;
    },

    async queue(limit: number): Promise<readonly QueueEntry[]> {
      // Only undecided items. A decided item leaves the queue but stays in
      // P-4 forever: nothing is deleted, so the queue is a view over the
      // append-only pair, not a mutable work list.
      //
      // M-8, and resolved question S2-3: the items come from the family's VIEW,
      // which for the observed family is a DIFFERENT CONNECTION from the one
      // `ReviewRecord` is read on, so these two reads are NOT one transaction
      // and cannot be made one. The decided set is therefore read AFTER the
      // items, so the filter is at least as fresh as the rows it filters and
      // the displayed set can only shrink. A decision that commits in between
      // leaves a STALE ROW on screen, which is not a correctness defect:
      // `ReviewRecord`'s unique index on `quarantineEventId` refuses a second
      // decision, so acting on a stale row returns `count === 0` and the route
      // answers 409. The filter is applied here rather than in SQL because
      // `notIn` cannot span two connections.
      //
      // BOTH reads are bounded (review finding 1, 7 December 2026). Before
      // this the view was read with NO LIMIT and the decided set was EVERY
      // decision ever recorded, so one request grew without limit as the
      // append-only tables grew.
      //
      // The filter still runs AFTER the page, so a page is not silently short
      // when the newest items happen to be decided -- which is why a single
      // bounded query cannot do it: for the observed family `ReviewRecord` is
      // on a DIFFERENT CONNECTION, so there is no join to push down. Instead
      // the view is paged, and each pass asks only about the ids in its own
      // page.
      //
      // shortcut: a page is short if more than QUEUE_PASS_CAP * limit of the
      // OLDEST items are all decided; raise the cap or add a decided-at
      // watermark if that ever happens in practice.
      //
      // `limit` and the offset are numbers from the route's own validation,
      // never strings, so they are interpolated; every value-bearing predicate
      // is parameterized.
      const collected: QueueRow[] = [];
      let offset = 0;
      for (let pass = 0; pass < QUEUE_PASS_CAP && collected.length < limit; pass += 1) {
        const page = await reader.$queryRawUnsafe<QueueRow>(
          `SELECT ${QUEUE_COLUMNS} FROM "${view}"
            ORDER BY "insertedAt" ASC, "eventId" ASC
            LIMIT ${limit} OFFSET ${offset}`,
        ) as unknown as QueueRow[];
        if (page.length === 0) break;
        offset += page.length;
        const decided = await prisma.reviewRecord.findMany({
          where: { quarantineEventId: { in: page.map((row) => row.eventId) } },
          select: { quarantineEventId: true },
        });
        const settled = new Set(decided.map((d) => d.quarantineEventId));
        for (const row of page) {
          if (!settled.has(row.eventId) && collected.length < limit) collected.push(row);
        }
      }
      return collected.map(toEntry);
    },

    async findItem(eventId: string): Promise<QueueEntry | undefined> {
      // M-8. `$1` is a parameter, not interpolation: the id reaches the
      // database as a value.
      const rows = await reader.$queryRawUnsafe<QueueRow>(
        `SELECT ${QUEUE_COLUMNS} FROM "${view}" WHERE "eventId" = $1::uuid LIMIT 1`,
        eventId,
      ) as unknown as QueueRow[];
      return rows.length === 0 ? undefined : toEntry(rows[0]!);
    },

    async decide(decision: Decision, event: ReviewSecurityEvent, knowledge?: KnowledgeWrite): Promise<boolean> {
      // AD-10 §6 case (a), owner decision D-6 option (i): the P-5 row and its
      // security event are written in ONE transaction, so both exist or
      // neither does. The mechanism is §6.1's option (b) — cbdc_app's
      // EXISTING INSERT privilege on SecurityEvent, in effect since Phase 3.2
      // — so no new role, grant or definer function is involved.
      // AD10-D14's option (c) remains the approved FUTURE design.
      return prisma.$transaction(async (tx) => {
        // Append-only, and the one-decision-per-item unique index — not a
        // prior read — is what makes it safe when two decisions arrive at once
        // (AD11-D4: a decision is always a new row, never an edit).
        const { count } = await tx.reviewRecord.createMany({
          data: {
            id: randomUUID(),
            quarantineEventId: decision.quarantineEventId,
            evidenceDigest: decision.evidenceDigest,
            outcome: decision.outcome,
            reviewerRef: decision.reviewerRef,
            reason: decision.reason,
            supersedingEventId: decision.supersedingEventId,
          },
          skipDuplicates: true,
        });
        // A duplicate is not a mutation, so it gets no security event: case (a)
        // pairs an event with a CHANGE, and this transaction changed nothing.
        if (count !== 1) return false;
        await writeSecurityEvent(tx, event);
        // Phase 3.6-L (A-1): append the knowledge record in the SAME
        // transaction, so it exists iff the decision does. It runs only here,
        // past count === 1, so a duplicate decision never double-writes; the
        // unique index on quarantineEventId is the backstop. Any failure throws
        // and rolls the whole decision back (atomic, fail-closed).
        if (knowledge !== undefined) {
          await tx.knowledgeUpdate.createMany({
            data: {
              id: randomUUID(),
              quarantineEventId: knowledge.quarantineEventId,
              factId: knowledge.factId,
              payloadHash: knowledge.payloadHash,
              source: knowledge.source,
              sourceTimestamp: knowledge.sourceTimestamp,
              confidence: knowledge.confidence,
              validationStatus: knowledge.validationStatus,
            },
            skipDuplicates: true,
          });
        }
        return true;
      });
    },

    async knowledgeUpdates(limit: number): Promise<readonly KnowledgeRecord[]> {
      const rows = await prisma.knowledgeUpdate.findMany({
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      return rows.map((r) => ({
        id: r.id,
        quarantineEventId: r.quarantineEventId,
        factId: r.factId,
        payloadHash: r.payloadHash,
        source: r.source,
        sourceTimestamp: r.sourceTimestamp,
        confidence: r.confidence,
        validationStatus: r.validationStatus,
        createdAt: r.createdAt,
      }));
    },

    async reviewerIdentity(
      issuer: string,
      subject: string,
      userId: string,
      event: Omit<ReviewSecurityEvent, "action">,
    ): Promise<ReviewerIdentity> {
      // The P-10 mapping, read and enrolled append-only. A reviewer is ACTIVE
      // iff an enrolment row exists and no deactivation row names it; both are
      // rows, so no UPDATE privilege is involved (see schema.prisma for why a
      // plain UNIQUE(issuer, subject) or an active-only index cannot work).
      //
      // AD-10 §6 case (a) names "a reviewer-identity row in the P-10 family"
      // alongside a review approval or refusal, so an ENROLMENT is a case (a)
      // mutation too and takes the same fail-closed treatment: the row and its
      // security event share one transaction (owner decision D-6 option (i)).
      // Reading an existing mapping mutates nothing and writes no event.
      const enrol = async (): Promise<string | undefined> =>
        prisma.$transaction(async (tx) => {
          const id = randomUUID();
          const { count } = await tx.reviewerIdentity.createMany({
            data: { id, kind: "enrolment", issuer, subject, userId, supersedesRef: null },
            skipDuplicates: true,
          });
          // count === 0 means the partial unique index already holds an
          // enrolment for this subject — a concurrent first use. The existing
          // row is then the identity, and it is read below. Nothing changed,
          // so no event is written.
          if (count !== 1) return undefined;
          await writeSecurityEvent(tx, { ...event, action: "reviewer_enrolled" });
          return id;
        });

      const existing = await prisma.reviewerIdentity.findFirst({
        where: { kind: "enrolment", issuer, subject },
        select: { id: true },
      });
      const reviewerRef = existing?.id ?? (await enrol()) ?? (
        await prisma.reviewerIdentity.findFirstOrThrow({
          where: { kind: "enrolment", issuer, subject },
          select: { id: true },
        })
      ).id;

      const revoked = await prisma.reviewerIdentity.findFirst({
        where: { kind: "deactivation", supersedesRef: reviewerRef },
        select: { id: true },
      });
      return { reviewerRef, active: revoked === null };
    },
  };
}
