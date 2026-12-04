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
// fact, and a knowledge-layer write needs Gate 2, which is CLOSED (D-4).

import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  SecurityLogUnavailableError,
  type Decision,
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

const QUEUE_SELECT = {
  eventId: true,
  eventType: true,
  subject: true,
  sourceId: true,
  reason: true,
  payloadHash: true,
  insertedAt: true,
  envelope: true,
} as const;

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

export function createPrismaReviewStore(prisma: PrismaClient): ReviewStore {
  return {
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
          // provenanceClass is the column default, fixed 'synthetic' by a CHECK
          // constraint: the server sets it, never the submitter.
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
      const decided = await prisma.reviewRecord.findMany({ select: { quarantineEventId: true } });
      const rows = await prisma.quarantinedEvent.findMany({
        where: { eventId: { notIn: decided.map((d) => d.quarantineEventId) } },
        select: QUEUE_SELECT,
        orderBy: [{ insertedAt: "asc" }, { eventId: "asc" }],
        take: limit,
      });
      return rows.map(toEntry);
    },

    async findItem(eventId: string): Promise<QueueEntry | undefined> {
      const row = await prisma.quarantinedEvent.findUnique({ where: { eventId }, select: QUEUE_SELECT });
      return row === null ? undefined : toEntry(row);
    },

    async decide(decision: Decision, event: ReviewSecurityEvent): Promise<boolean> {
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
        return true;
      });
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
