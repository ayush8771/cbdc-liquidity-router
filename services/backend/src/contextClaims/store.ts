// The Prisma-backed ContextClaimStore (AD-11 P-6). The ONLY database access
// this feature performs: a read-only ownership lookup on the P-1 record, and
// the P-6 insert.
//
// Both run outside any P-1 transaction (AD-6 §6.1, AD-11 §4): a claim is never
// written in the transaction of a routing record or its audit row, and no
// foreign key links the two, so a claim can neither block nor cascade a P-1
// write. Inserts only — append-only, no update and no delete (AD11-D13: the
// pilot never erases).

import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { ContextClaim, ContextClaimStore, OwnedRecord, RequestKind } from "./port.js";

/** The P-6 constraint, named here because the migration and the harness both refer to it. */
export const CONTEXT_CLAIM_UNIQUE_INDEX = "ContextClaim_requestKind_recordId_key";

export function createPrismaContextClaimStore(prisma: PrismaClient): ContextClaimStore {
  return {
    async findRecord(kind: RequestKind, recordId: string): Promise<OwnedRecord | undefined> {
      // Exactly the three columns AD-7 §8.1 permits: no amount, corridor,
      // policy, state or engine response is read.
      const select = { id: true, createdById: true, createdAt: true } as const;
      const row =
        kind === "transaction"
          ? await prisma.transactionRequest.findUnique({ where: { id: recordId }, select })
          : await prisma.comparison.findUnique({ where: { id: recordId }, select });
      return row ?? undefined;
    },

    async insert(claim: ContextClaim): Promise<boolean> {
      // `skipDuplicates` and the returned count, NOT a caught error. The duplicate is a normal
      // outcome here (AD-7 §8's non-blocking 4), and deciding it from Prisma's error metadata was
      // wrong: `createMany` does not report P2002 in the shape `create` does, so a real duplicate
      // surfaced as a 500 instead of the 409. ON CONFLICT DO NOTHING makes the answer a number.
      //
      // The only unique constraints on the table are the primary key and the P-6 index, and `id`
      // is a fresh randomUUID, so `count === 0` can only be the P-6 duplicate.
      const { count } = await prisma.contextClaim.createMany({
        data: {
          id: randomUUID(),
          requestKind: claim.requestKind,
          recordId: claim.recordId,
          capturedAt: claim.capturedAt,
          userId: claim.userId,
          // The server does not correct or enrich the claim from its own state
          // (AD-7 §8 "Trust"); trustLevel and receivedAt are the column
          // defaults, both set by the server, never by the client.
          items: claim.items as unknown as object,
        },
        skipDuplicates: true,
      });
      return count === 1;
    },
  };
}
