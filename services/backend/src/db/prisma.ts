import { PrismaClient } from "@prisma/client";
import type { Logger } from "../logger.js";

// The application's single PrismaClient. Prisma connects lazily, on the first
// query. Prisma's own warnings and errors are routed as events to our logger
// without their message text, which can name the database host or user.

let instance: { client: PrismaClient; databaseUrl: string } | undefined;

export function getPrismaClient(databaseUrl: string, logger: Logger): PrismaClient {
  if (instance !== undefined) {
    if (instance.databaseUrl !== databaseUrl) {
      throw new Error("PrismaClient already exists for a different DATABASE_URL");
    }
    return instance.client;
  }
  const client = new PrismaClient({
    datasourceUrl: databaseUrl,
    log: [
      { emit: "event", level: "warn" },
      { emit: "event", level: "error" },
    ],
  });
  attachPrismaLogging(client, logger);
  instance = { client, databaseUrl };
  return client;
}

// Phase 3.3-L S2: the observed-family reader is a SECOND connection, on a
// different role, and `getPrismaClient` deliberately refuses a second URL. It
// gets its own slot rather than relaxing that refusal — one read-only client,
// created only when OBSERVED_READER_DATABASE_URL is configured.
let observedInstance: { client: PrismaClient; databaseUrl: string } | undefined;

export function getObservedReaderClient(databaseUrl: string, logger: Logger): PrismaClient {
  if (observedInstance !== undefined) {
    if (observedInstance.databaseUrl !== databaseUrl) {
      throw new Error("observed reader client already exists for a different OBSERVED_READER_DATABASE_URL");
    }
    return observedInstance.client;
  }
  const client = new PrismaClient({
    datasourceUrl: databaseUrl,
    log: [
      { emit: "event", level: "warn" },
      { emit: "event", level: "error" },
    ],
  });
  attachPrismaLogging(client, logger);
  observedInstance = { client, databaseUrl };
  return client;
}

// Phase 3.6-L-partial S6: the review queue's observed-family reader is a THIRD
// connection on a THIRD role. It cannot share the observed slot:
// `cbdc_obs_reader_observed` holds no privilege on the observed QUARANTINE
// view, and `cbdc_review_reader_observed` holds nothing but that view.
let reviewReaderInstance: { client: PrismaClient; databaseUrl: string } | undefined;

export function getReviewReaderClient(databaseUrl: string, logger: Logger): PrismaClient {
  if (reviewReaderInstance !== undefined) {
    if (reviewReaderInstance.databaseUrl !== databaseUrl) {
      throw new Error("review reader client already exists for a different REVIEW_READER_DATABASE_URL");
    }
    return reviewReaderInstance.client;
  }
  const client = new PrismaClient({
    datasourceUrl: databaseUrl,
    log: [
      { emit: "event", level: "warn" },
      { emit: "event", level: "error" },
    ],
  });
  attachPrismaLogging(client, logger);
  reviewReaderInstance = { client, databaseUrl };
  return client;
}

/** Disconnects and forgets the clients, if any were created. */
export async function disconnectPrismaClient(): Promise<void> {
  const current = instance;
  const observed = observedInstance;
  const reviewReader = reviewReaderInstance;
  instance = undefined;
  observedInstance = undefined;
  reviewReaderInstance = undefined;
  if (current !== undefined) await current.client.$disconnect();
  if (observed !== undefined) await observed.client.$disconnect();
  if (reviewReader !== undefined) await reviewReader.client.$disconnect();
}

export interface PrismaEventSource {
  $on(event: "warn" | "error", callback: (event: unknown) => void): void;
}

export function attachPrismaLogging(client: PrismaEventSource, logger: Logger): void {
  client.$on("warn", () => logger.warn("database client warning"));
  client.$on("error", () => logger.error("database client error"));
}
