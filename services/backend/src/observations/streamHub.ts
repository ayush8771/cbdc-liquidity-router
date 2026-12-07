import type { Logger } from "../logger.js";
import {
  DRAIN_TIMEOUT_MS,
  HEARTBEAT_INTERVAL_MS,
  MAX_MESSAGE_BYTES,
  MAX_PENDING_ROUTE_STATUS,
  MAX_STREAMS_PER_USER,
  MAX_STREAMS_TOTAL,
  PAIR_KEYS,
  PROFILE,
  PROTOCOL_VERSION,
  PROTOCOL_VERSION_MINOR,
  SHUTDOWN_DESTROY_AFTER_MS,
  SOURCE_ID,
  type SourceProfile,
  type SourceStatus,
} from "./constants.js";
import { timestampMs, type FxEnvelope } from "./envelope.js";
import { NO_INSTRUMENTS, type ObservationInstruments } from "../metrics/port.js";
import { assertServableProfile, evaluateAll, evaluateValue, formatServerTime } from "./freshness.js";
import { systemClock, type Clock } from "./poller.js";

// SSE connections for `GET /api/rt/v1/observations/stream` (AD-1 v0.5 §3.2,
// §3.5). Messages are built when written, so `stream_seq`, `server_time` and
// every age are computed at write time, once per message.
//
// - Limits: 3 streams per user, 20 in total. Check and reservation are one
//   synchronous step; a new stream never evicts an old one.
// - A slot is released exactly once, on the first of close, error or shutdown.
// - Backpressure: when a write reports a full buffer, at most one pending
//   update per pair and one pending heartbeat are kept (newest wins: an update
//   is rebuilt from the current event at write) and written on `drain`. No
//   drain within 10 s destroys the stream. The poller never waits on a stream.
// - Cleanup removes listeners and timers and drops pending data.
// - Logs carry a connection number, user ID and reason only: no token, header
//   or payload.

/** What a connection writes to: a ServerResponse in production. */
export interface StreamSink {
  write(chunk: string): boolean;
  end(): void;
  destroy(): void;
  on(event: "drain" | "close" | "error", listener: (...args: unknown[]) => void): unknown;
  off(event: "drain" | "close" | "error", listener: (...args: unknown[]) => void): unknown;
}

export interface Slot {
  readonly userId: string;
  /**
   * The session this stream belongs to, under AUTH_MODE=oidc: the SHA-256 of
   * its id. undefined under AUTH_MODE=dev, where there is no session and a
   * stream is therefore never revoked.
   *
   * Revocation is keyed on THIS, not on the user (D-27 correction C1), so
   * ending one session leaves the same user's other sessions untouched.
   */
  readonly sessionIdSha256: string | undefined;
  /** Idempotent; true only on the call that actually released it. */
  release(): boolean;
}

export type ReserveResult = { ok: true; slot: Slot } | { ok: false; reason: "limit" | "shutting_down" };

export interface StreamHub {
  reserve(userId: string, sessionIdSha256?: string): ReserveResult;
  /**
   * Closes every stream of ONE session and returns how many were closed
   * (AD10-D13). Streams of other sessions, including the same user's, are
   * untouched. Called on logout and on expiry, from app.ts.
   */
  closeSession(sessionIdSha256: string): number;
  /** Writes the snapshot and keeps the stream open. The slot belongs to the stream from here. */
  open(slot: Slot, sink: StreamSink, meta?: { requestId?: string; acceptsMinor?: boolean }): void;
  /** One `update` to every stream, for the pair's current event. */
  publishUpdate(base: string, quote: string): void;
  /**
   * One `route_status` (AD-7 §5) to the streams of the submitting user ONLY,
   * and only to those whose client accepted protocol 1.1 (AD7-D7(a)). Returns
   * how many streams it was addressed to. Never created by an observation.
   */
  publishRouteStatus(status: RouteStatusMessage): number;
  /** One immediate `heartbeat` to every stream (source status change). */
  publishHeartbeat(): void;
  /** First shutdown step (§3.5): refuse new streams (503) from now on. Idempotent. */
  refuseNew(): void;
  /** Refuse new streams (if not already), end all, destroy any left after 1 s. */
  shutdown(): Promise<void>;
  isShuttingDown(): boolean;
  stats(): { total: number; byUser: Record<string, number>; reserved: number };
  /** Route statuses dropped by the §7 pending bound, counted since start. */
  routeStatusDrops(): number;
}

export interface StreamHubOptions {
  lookup: (base: string, quote: string) => FxEnvelope | undefined;
  sourceStatus: () => SourceStatus;
  logger: Logger;
  clock?: Clock;
  profile?: SourceProfile;
  limits?: { perUser?: number; total?: number };
  /**
   * The session backstop (AD10-D13): asked at each heartbeat whether a
   * stream's session is still live. A false answer closes that stream.
   *
   * It arrives as a plain function from app.ts, the only module allowed to
   * compose both sides (AD-6 B-3), so this directory gains no import.
   */
  verifySession?: (sessionIdSha256: string) => Promise<boolean>;
  timings?: { heartbeatMs?: number; drainTimeoutMs?: number; shutdownDestroyMs?: number };
  /** Phase 3.7-S: AD-8 §7.1 instruments. Absent records nothing. */
  instruments?: ObservationInstruments;
}

type MessageType = "snapshot" | "update" | "heartbeat" | "route_status";

/**
 * A terminal route status, as the hub receives it from the neutral port
 * (AD-7 §5.1 option (a)). `recordId` is the persisted v0.4 record id and the
 * correlation key; it is never X-Request-Id. No amount, corridor, allocation,
 * policy or engine field exists here.
 */
export interface RouteStatusMessage {
  readonly userId: string;
  readonly kind: "transaction" | "comparison";
  readonly recordId: string;
  readonly status: "completed" | "failed";
  readonly code?: string;
}

/**
 * One SSE frame, or undefined when its `data:` JSON exceeds the §3.2 limit
 * of 64 KiB, measured in UTF-8 bytes. Exactly MAX_MESSAGE_BYTES is allowed.
 */
export function encodeFrame(type: string, json: string): string | undefined {
  if (Buffer.byteLength(json, "utf8") > MAX_MESSAGE_BYTES) return undefined;
  return `event: ${type}\ndata: ${json}\n\n`;
}

export function createStreamHub(options: StreamHubOptions): StreamHub {
  const { lookup, sourceStatus, logger } = options;
  const clock = options.clock ?? systemClock;
  const profile = options.profile ?? PROFILE;
  // Express refuses to serve a stream whose profile has no positive
  // withdrawal threshold (§3.2): fail at construction, before any stream.
  assertServableProfile(profile);
  const verifySession = options.verifySession;
  const instruments = options.instruments ?? NO_INSTRUMENTS;
  const perUser = options.limits?.perUser ?? MAX_STREAMS_PER_USER;
  const total = options.limits?.total ?? MAX_STREAMS_TOTAL;
  const heartbeatMs = options.timings?.heartbeatMs ?? HEARTBEAT_INTERVAL_MS;
  const drainTimeoutMs = options.timings?.drainTimeoutMs ?? DRAIN_TIMEOUT_MS;
  const shutdownDestroyMs = options.timings?.shutdownDestroyMs ?? SHUTDOWN_DESTROY_AFTER_MS;

  // Reserved slots, open or not yet opened.
  const reservedByUser = new Map<string, number>();
  let reservedTotal = 0;
  const connections = new Set<Connection>();
  let shuttingDown = false;
  let ended = false;
  let nextConnectionId = 1;
  /** Counted, never logged with content: statuses dropped by the §7 bound. */
  let droppedStatuses = 0;

  function reserve(userId: string, sessionIdSha256?: string): ReserveResult {
    if (shuttingDown) {
      instruments.streamRejected("SHUTTING_DOWN");
      return { ok: false, reason: "shutting_down" };
    }
    const mine = reservedByUser.get(userId) ?? 0;
    if (reservedTotal >= total || mine >= perUser) {
      instruments.streamRejected("STREAM_LIMIT");
      return { ok: false, reason: "limit" };
    }
    reservedByUser.set(userId, mine + 1);
    reservedTotal += 1;
    let released = false;
    return {
      ok: true,
      slot: {
        userId,
        sessionIdSha256,
        release() {
          if (released) return false;
          released = true;
          reservedTotal -= 1;
          const left = (reservedByUser.get(userId) ?? 1) - 1;
          if (left > 0) reservedByUser.set(userId, left);
          else reservedByUser.delete(userId);
          return true;
        },
      },
    };
  }

  function buildMessage(type: MessageType, seq: number, pair?: string, status?: RouteStatusMessage): string | undefined {
    const now = clock.now();
    const message: Record<string, unknown> = {
      // 1.1 only for the message type that needs it; 1.0 messages are byte-for-byte unchanged.
      protocol_version: type === "route_status" ? PROTOCOL_VERSION_MINOR : PROTOCOL_VERSION,
      type,
      stream_seq: seq,
      server_time: formatServerTime(now),
      source: { source_id: SOURCE_ID, status: sourceStatus() },
    };
    if (type === "snapshot") {
      message.profile = { ...profile };
      // Same profile as the one advertised above and used for updates (L-2).
      message.values = evaluateAll(lookup, now, profile);
    } else if (type === "update" && pair !== undefined) {
      const [base, quote] = pair.split("/") as [string, string];
      message.value = evaluateValue(base, quote, lookup(base, quote), now, profile);
    } else if (type === "route_status" && status !== undefined) {
      // AD-7 §5 "Content": the correlation key, kind, status, server time and,
      // on a persisted failure, the v0.4 error code. Under §5.1(a) the record
      // id IS the correlation key, so it appears once, as `record_id`.
      message.request_kind = status.kind;
      message.record_id = status.recordId;
      message.status = status.status;
      message.at = formatServerTime(now);
      if (status.code !== undefined) message.code = status.code;
    }
    return encodeFrame(type, JSON.stringify(message));
  }

  class Connection {
    readonly id = nextConnectionId++;
    /** The stream's user, for addressing a route status (AD-7 §5). */
    get userId(): string {
      return this.slot.userId;
    }
    /** The session this stream belongs to, for session-specific revocation. */
    get sessionIdSha256(): string | undefined {
      return this.slot.sessionIdSha256;
    }

    private seq = 0;
    private closed = false;
    private blocked = false;
    private readonly pendingPairs = new Set<string>();
    /** Newest status per correlation key (AD-7 §5 "Coalescing", §7). */
    private readonly pendingStatuses = new Map<string, RouteStatusMessage>();
    private pendingHeartbeat = false;
    private heartbeatTimer: unknown;
    private drainTimer: unknown;
    readonly done: Promise<void>;
    private finished = false;
    private resolveDoneOnce!: () => void;

    constructor(
      private readonly slot: Slot,
      private readonly sink: StreamSink,
      private readonly requestId: string | undefined,
      /** AD7-D7(a): true only when the client stated it accepts 1.1. */
      readonly acceptsMinor: boolean,
    ) {
      this.done = new Promise((resolve) => (this.resolveDoneOnce = resolve));
      this.onDrain = this.onDrain.bind(this);
      this.onClose = this.onClose.bind(this);
      this.onError = this.onError.bind(this);
      sink.on("drain", this.onDrain);
      sink.on("close", this.onClose);
      sink.on("error", this.onError);
    }

    start(): void {
      instruments.streamOpened("client_connect");
      logger.info("observation stream opened", {
        connection: this.id,
        userId: this.slot.userId,
        requestId: this.requestId,
      });
      this.send("snapshot");
      this.armHeartbeat();
    }

    send(type: MessageType, pair?: string, status?: RouteStatusMessage): void {
      if (this.closed) return;
      if (this.blocked) {
        if (type === "update" && pair !== undefined) {
          // A pair already pending means the value queued a moment ago is
          // superseded by this one and will never be transmitted: that is the
          // G-2 coalescing §6.3 describes, counted rather than assumed. The
          // newest value is always the one sent, because an update is rebuilt
          // from the pair's CURRENT event at write time, so nothing here can
          // drop a value that was not superseded (`newestDropped` stays zero).
          if (this.pendingPairs.has(pair)) instruments.coalesced();
          this.pendingPairs.add(pair);
        }
        else if (type === "heartbeat") this.pendingHeartbeat = true;
        else if (type === "route_status" && status !== undefined) this.queueStatus(status);
        return;
      }
      this.writeNow(type, pair, status);
    }

    /**
     * AD-7 §5 "Coalescing" and §7: newest status per correlation key, at most
     * 20 pending. Every status is terminal under §5.1(a), so the bound drops
     * the OLDEST terminal entry — insertion order, which Map preserves.
     */
    private queueStatus(status: RouteStatusMessage): void {
      this.pendingStatuses.delete(status.recordId);
      this.pendingStatuses.set(status.recordId, status);
      while (this.pendingStatuses.size > MAX_PENDING_ROUTE_STATUS) {
        const oldest = this.pendingStatuses.keys().next();
        if (oldest.done === true) break;
        this.pendingStatuses.delete(oldest.value);
        droppedStatuses += 1;
      }
    }

    private writeNow(type: MessageType, pair?: string, status?: RouteStatusMessage): void {
      this.seq += 1;
      const text = buildMessage(type, this.seq, pair, status);
      if (text === undefined) {
        // Cannot happen with validated envelopes; never send an oversized event.
        this.close("message_too_large", true);
        return;
      }
      let ok: boolean;
      try {
        ok = this.sink.write(text);
      } catch {
        this.close("write_error", true);
        return;
      }
      if (ok) this.recordDelivery(type, pair);
      if (!ok && !this.closed) {
        instruments.backpressure();
        this.blocked = true;
        this.drainTimer = clock.setTimeout(() => {
          this.drainTimer = undefined;
          instruments.destroyedNoDrain();
          this.close("drain_timeout", true);
        }, drainTimeoutMs);
      }
    }

    /**
     * AD-8 §3.1 as far as this process can see it: `retrieved_at` (T1) to the
     * moment the frame was handed to the socket (T5), on one clock. T5 to T6
     * is the browser's and is measured by the harness-only T6 probe; the two
     * are never added together, and this figure is never reported as an
     * end-to-end T1-to-T6 number.
     */
    private recordDelivery(type: MessageType, pair?: string): void {
      if (type !== "update" || pair === undefined) return;
      const [base, quote] = pair.split("/") as [string, string];
      const event = lookup(base, quote);
      // Phase 3.5-L: only THIS pipeline's own events. Since the lookup can now
      // return an observed value (a published rate whose `retrieved_at` is
      // hours or days old), measuring it here would put that age into the
      // §3.1 delivery histogram — which is exit criterion 9's evidence — and
      // hold alerts L-1 and L-2 permanently true. An externally published
      // timestamp is not a T1 for this process, so the sample is skipped.
      if (event !== undefined && event.source.source_id !== SOURCE_ID) return;
      const retrieved = event?.timestamps.retrieved_at;
      if (retrieved === undefined) return;
      const t1 = timestampMs(retrieved);
      if (t1 === undefined) return;
      instruments.delivery(Math.max(0, clock.now() - t1), "fx_rate");
    }

    private onDrain(): void {
      if (this.closed || !this.blocked) return;
      this.blocked = false;
      if (this.drainTimer !== undefined) clock.clearTimeout(this.drainTimer);
      this.drainTimer = undefined;
      for (const pair of PAIR_KEYS) {
        if (this.blocked || this.closed) return;
        if (!this.pendingPairs.delete(pair)) continue;
        this.writeNow("update", pair);
      }
      for (const [key, status] of [...this.pendingStatuses]) {
        if (this.blocked || this.closed) return;
        this.pendingStatuses.delete(key);
        this.writeNow("route_status", undefined, status);
      }
      if (!this.blocked && !this.closed && this.pendingHeartbeat) {
        this.pendingHeartbeat = false;
        this.writeNow("heartbeat");
      }
    }

    private armHeartbeat(): void {
      this.heartbeatTimer = clock.setTimeout(() => {
        this.heartbeatTimer = undefined;
        if (this.closed) return;
        this.send("heartbeat");
        this.armHeartbeat();
        // The backstop (AD10-D13): a session that has disappeared from the
        // store — expired, revoked elsewhere, removed by retention — closes
        // the stream within one heartbeat. Immediate revocation goes through
        // closeSession(); this catches everything that did not.
        const session = this.slot.sessionIdSha256;
        if (verifySession === undefined || session === undefined) return;
        void verifySession(session).then(
          (live) => {
            if (!live && !this.closed) this.close("session_ended", true);
          },
          () => {
            // A rejected check is also a check that cannot confirm the session,
            // so it closes the stream too (AD-10 §4.3 item 9). createSessionAuth
            // already answers false rather than rejecting; this covers any other
            // implementation of the hook.
            if (!this.closed) this.close("session_ended", true);
          },
        );
      }, heartbeatMs);
    }

    private onClose(): void {
      this.close("client_closed", false);
      this.resolveDone();
    }

    private onError(): void {
      this.close("error", true);
    }

    /** Idempotent. Releases the slot, clears timers, drops pending data. */
    close(reason: string, destroy: boolean): void {
      if (this.closed) return;
      this.closed = true;
      this.slot.release();
      connections.delete(this);
      if (this.heartbeatTimer !== undefined) clock.clearTimeout(this.heartbeatTimer);
      if (this.drainTimer !== undefined) clock.clearTimeout(this.drainTimer);
      this.heartbeatTimer = undefined;
      this.drainTimer = undefined;
      this.pendingPairs.clear();
      this.pendingHeartbeat = false;
      this.sink.off("drain", this.onDrain);
      this.sink.off("error", this.onError);
      // The close listener stays until it fires, so shutdown can await it;
      // it holds nothing once the connection is closed.
      logger.info("observation stream closed", { connection: this.id, userId: this.slot.userId, reason });
      if (destroy) {
        this.sink.destroy();
        this.resolveDone();
      }
    }

    /** Shutdown: release now, end gracefully. */
    end(): void {
      if (this.closed) return;
      this.close("shutdown", false);
      try {
        this.sink.end();
      } catch {
        this.sink.destroy();
        this.resolveDone();
      }
    }

    /** The sink has closed or been destroyed. */
    private resolveDone(): void {
      if (this.finished) return;
      this.finished = true;
      this.resolveDoneOnce();
    }

    /** Shutdown straggler: destroy only a sink that has not closed yet. */
    forceDestroy(): void {
      if (this.finished) return;
      this.sink.destroy();
      this.resolveDone();
    }
  }

  return {
    reserve,
    closeSession(sessionIdSha256) {
      let closed = 0;
      for (const c of [...connections]) {
        if (c.sessionIdSha256 !== sessionIdSha256) continue;
        c.close("session_ended", true);
        closed += 1;
      }
      return closed;
    },
    open(slot, sink, meta = {}) {
      if (shuttingDown) {
        slot.release();
        sink.destroy();
        return;
      }
      const connection = new Connection(slot, sink, meta.requestId, meta.acceptsMinor === true);
      connections.add(connection);
      connection.start();
    },
    publishUpdate(base, quote) {
      const key = `${base}/${quote}`;
      if (!PAIR_KEYS.includes(key)) return;
      for (const c of [...connections]) c.send("update", key);
    },
    publishRouteStatus(status) {
      let addressed = 0;
      for (const c of [...connections]) {
        // The submitting user's own streams only (AD-7 §5 "Recipients"), and
        // only those that negotiated 1.1. Checked at every send against the
        // stream's in-memory state; no database read.
        if (c.userId !== status.userId || !c.acceptsMinor) continue;
        c.send("route_status", undefined, status);
        addressed += 1;
      }
      return addressed;
    },
    publishHeartbeat() {
      for (const c of [...connections]) c.send("heartbeat");
    },
    refuseNew() {
      shuttingDown = true;
    },
    async shutdown() {
      if (ended) return;
      ended = true;
      shuttingDown = true;
      const open = [...connections];
      for (const c of open) {
        c.end();
      }
      if (open.length === 0) return;
      let timer: unknown;
      const forced = new Promise<void>((resolve) => {
        timer = clock.setTimeout(() => {
          for (const c of open) c.forceDestroy();
          resolve();
        }, shutdownDestroyMs);
      });
      await Promise.race([Promise.all(open.map((c) => c.done)), forced]);
      clock.clearTimeout(timer);
    },
    isShuttingDown: () => shuttingDown,
    routeStatusDrops: () => droppedStatuses,
    stats() {
      const byUser: Record<string, number> = {};
      for (const [user, n] of reservedByUser) byUser[user] = n;
      return { total: connections.size, byUser, reserved: reservedTotal };
    },
  };
}
