import type { AuthUser } from "../../src/auth/devAuth.js";
import type {
  NewSession,
  SecurityEventInput,
  SecurityLog,
  SessionStore,
  StoredSession,
} from "../../src/auth/sessionStore.js";

// An in-memory session store and security log for the Phase 3.2 tests
// (D-27 §6). `fail` makes any store call throw, which is how the fail-closed
// 503 path is exercised without a database.

export interface FakeStore extends SessionStore {
  rows: Map<string, StoredSession>;
  users: Map<string, AuthUser>;
  /** When set, every store method throws it. */
  fail: Error | undefined;
  /** Every call made, for ordering assertions. */
  calls: string[];
}

export function fakeStore(users: AuthUser[] = []): FakeStore {
  const store: FakeStore = {
    rows: new Map(),
    users: new Map(users.map((u) => [u.userId, u])),
    fail: undefined,
    calls: [],

    async create(session: NewSession) {
      store.calls.push("create");
      if (store.fail) throw store.fail;
      store.rows.set(session.idSha256, { ...session, lastSeenAt: session.createdAt });
    },
    async load(idSha256) {
      store.calls.push("load");
      if (store.fail) throw store.fail;
      return store.rows.get(idSha256);
    },
    async touch(idSha256, at) {
      store.calls.push("touch");
      if (store.fail) throw store.fail;
      const row = store.rows.get(idSha256);
      if (row !== undefined) store.rows.set(idSha256, { ...row, lastSeenAt: at });
    },
    async remove(idSha256) {
      store.calls.push("remove");
      if (store.fail) throw store.fail;
      return store.rows.delete(idSha256);
    },
    async findUser(userId) {
      store.calls.push("findUser");
      if (store.fail) throw store.fail;
      return store.users.get(userId);
    },
  };
  return store;
}

export interface FakeSecurityLog {
  log: SecurityLog;
  events: SecurityEventInput[];
  actions: () => string[];
}

export function fakeSecurityLog(): FakeSecurityLog {
  const events: SecurityEventInput[] = [];
  return {
    log: (event) => void events.push(event),
    events,
    actions: () => events.map((e) => e.action),
  };
}

/** A security log that throws, to prove the caller never depends on it. */
export function throwingSecurityLog(): SecurityLog {
  return () => {
    throw new Error("security log is down");
  };
}

export const ANALYST: AuthUser = { userId: "u-analyst-1", email: "analyst@example.test", role: "analyst" };
export const VIEWER: AuthUser = { userId: "u-viewer-1", email: "viewer@example.test", role: "viewer" };
