import type { PrismaClient } from "@prisma/client";
import type { AuthUser } from "../auth/devAuth.js";
import type { NewSession, SecurityEventInput, SecurityLog, SessionStore, StoredSession } from "../auth/sessionStore.js";
import type { Logger } from "../logger.js";

// Prisma-backed session storage (P-8) and security-event writing (P-7),
// per AD-11 Part A. The session logic itself is in src/auth/session.ts and
// imports no database code.
//
// cbdc_app holds SELECT/INSERT/UPDATE/DELETE on Session and INSERT only on
// SecurityEvent, so nothing here ever reads, updates or deletes a security
// event (`npm run db:roles:verify` checks that against a live database).

export function createPrismaSessionStore(prisma: PrismaClient): SessionStore {
  return {
    async create(session: NewSession) {
      await prisma.session.create({ data: session });
    },

    async load(idSha256) {
      const row = await prisma.session.findUnique({
        where: { idSha256 },
        select: { idSha256: true, userId: true, createdAt: true, lastSeenAt: true, expiresAt: true },
      });
      return row ?? undefined;
    },

    async touch(idSha256, at) {
      // updateMany, not update: a row removed concurrently (logout, retention)
      // must not throw here. Expiry is decided by the caller from the row it
      // already read.
      await prisma.session.updateMany({ where: { idSha256 }, data: { lastSeenAt: at } });
    },

    async remove(idSha256) {
      const { count } = await prisma.session.deleteMany({ where: { idSha256 } });
      return count > 0;
    },

    async findUser(userId) {
      const row = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, role: true },
      });
      if (row === null) return undefined;
      // The role comes from the seeded user, never from an IdP claim
      // (D-27 R8, AD10-D18: no new roles, no IdP-driven authorization).
      return { userId: row.id, email: row.email, role: row.role } satisfies AuthUser;
    },
  };
}

/**
 * A security-event writer that never throws (AD-11 Part A §3; D-27 C4).
 *
 * This is the only fail-open path in Phase 3.2. A failed durable insert falls
 * back to stdout with `durable: false`, and the request, sign-in or sign-out
 * carries on. Authentication and authorization never use this escape: they
 * fail closed.
 *
 * Without a database (no DATABASE_URL) every event goes to the fallback, so
 * the development and test paths still record them, undurably.
 */
export function createSecurityLog(prisma: PrismaClient | undefined, logger: Logger): SecurityLog {
  return (event: SecurityEventInput) => {
    const fallback = (reason: string) => {
      // The event's own fields only: no token, cookie, header or payload.
      logger.warn("security event not durable", {
        durable: false,
        reason,
        action: event.action,
        outcome: event.outcome,
        userId: event.userId,
        idpIssuer: event.idpIssuer,
        idpSubject: event.idpSubject,
        requestId: event.requestId,
        detail: event.detail,
      });
    };
    if (prisma === undefined) {
      fallback("no database configured");
      return;
    }
    // Deliberately not awaited: logging must never add latency to, or fail,
    // the request it describes.
    //
    // createMany, not create: Prisma compiles `create` to INSERT … RETURNING every column, which
    // needs SELECT. SecurityEvent is INSERT-only for cbdc_app (AD-11 Part A), so `create` fails
    // with "permission denied for table SecurityEvent" and every event silently falls back to the
    // log. createMany emits a plain INSERT and nothing is read back, which is what the role allows.
    void prisma.securityEvent
      .createMany({
        data: {
          action: event.action,
          outcome: event.outcome,
          userId: event.userId ?? null,
          idpIssuer: event.idpIssuer ?? null,
          idpSubject: event.idpSubject ?? null,
          sessionIdSha256: event.sessionIdSha256 ?? null,
          requestId: event.requestId ?? null,
          detail: event.detail ?? null,
        },
      })
      .then(
        () => {
          logger.info("security event", {
            durable: true,
            action: event.action,
            outcome: event.outcome,
            userId: event.userId,
            requestId: event.requestId,
          });
        },
        (error: unknown) => fallback(error instanceof Error ? error.name : "write failed"),
      );
  };
}
