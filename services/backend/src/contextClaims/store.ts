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
import { prismaErrorCode } from "../db/errors.js";
import type { ContextClaim, ContextClaimStore, OwnedRecord, RequestKind } from "./port.js";

export const CONTEXT_CLAIM_UNIQUE_INDEX = "ContextClaim_requestKind_recordId_key";

/**
 * True only for a P2002 on ContextClaim's (requestKind, recordId) constraint.
 * Prisma reports the model in meta.modelName and the constraint in meta.target,
 * either as the field list or as the index name depending on the engine.
 * Without both pieces of evidence the error is not treated as the duplicate:
 * any other P2002 is a real fault and must surface as a 500.
 */
export function isClaimConflict(error: unknown): boolean {
  if (prismaErrorCode(error) !== "P2002") return false;
  const meta = (error as { meta?: unknown }).meta;
  if (typeof meta !== "object" || meta === null) return false;
  const { modelName, target } = meta as { modelName?: unknown; target?: unknown };
  if (modelName !== undefined && modelName !== "ContextClaim") return false;
  if (Array.isArray(target)) {
    // `modelName` is not required here: createMany reports the constraint
    // without it on some engines, and the check above has already rejected any
    // other model. No other model carries this exact field pair.
    return target.length === 2 && target.includes("requestKind") && target.includes("recordId");
  }
  return target === CONTEXT_CLAIM_UNIQUE_INDEX;
}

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
      try {
        await prisma.contextClaim.createMany({
          data: {
            id: randomUUID(),
            requestKind: claim.requestKind,
            recordId: claim.recordId,
            capturedAt: claim.capturedAt,
            userId: claim.userId,
            // The server does not correct or enrich the claim from its own
            // state (AD-7 §8 "Trust"); trustLevel and receivedAt are the
            // column defaults, both set by the server, never by the client.
            items: claim.items as unknown as object,
          },
        });
        return true;
      } catch (error) {
        if (isClaimConflict(error)) return false;
        throw error;
      }
    },
  };
}
