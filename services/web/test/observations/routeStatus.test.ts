import { describe, expect, it } from "vitest";
import { createRouteStatusStore, MAX_KEPT } from "../../src/features/routeStatus/store";
import { recordT6Render, recordT6Sample, T6_ENABLED } from "../../src/features/observations/t6Probe";
import type { RouteStatus } from "../../src/features/routeStatus/types";
import { decodeMessage } from "../../src/features/observations/validate";

/* Phase 3.5-S client side: decoding a 1.1 `route_status` (AD-7 §5), the
 * separate store (§5.2 "Client"), and the harness-only T6 hook (AD8-Q9). */

const ctx = { lastSeq: 1, profile: null };
const message = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    protocol_version: "1.1",
    type: "route_status",
    stream_seq: 2,
    server_time: "2026-11-24T10:00:00.000Z",
    source: { source_id: "synthetic.fx", status: "ok" },
    request_kind: "transaction",
    record_id: "c0a8012e-7d3b-4f5e-9a51-2b1f3c4d5e6f",
    status: "completed",
    at: "2026-11-24T10:00:00.000Z",
    ...over,
  });

describe("route_status decoding (AD-7 §5)", () => {
  it("accepts a well-formed 1.1 status and carries only its own fields", () => {
    const decoded = decodeMessage("route_status", message({ status: "failed", code: "INFERENCE_FAILED" }), ctx);
    expect(decoded).toEqual({
      kind: "route_status",
      seq: 2,
      status: {
        requestKind: "transaction",
        recordId: "c0a8012e-7d3b-4f5e-9a51-2b1f3c4d5e6f",
        status: "failed",
        at: "2026-11-24T10:00:00.000Z",
        code: "INFERENCE_FAILED",
      },
    });
  });

  it.each([
    ["an unknown request_kind", { request_kind: "routing" }],
    ["a missing record_id", { record_id: undefined }],
    ["an over-long record_id", { record_id: "x".repeat(65) }],
    ["a non-terminal status", { status: "in_progress" }],
    ["a malformed at", { at: "2026-11-24 10:00:00" }],
  ])("faults on %s", (_name, over) => {
    expect(decodeMessage("route_status", message(over), ctx).kind).toBe("fault");
  });

  it("still applies the common checks first: a sequence gap is a fault, a 2.x version a stop", () => {
    expect(decodeMessage("route_status", message({ stream_seq: 9 }), ctx).kind).toBe("fault");
    expect(decodeMessage("route_status", message({ protocol_version: "2.0" }), ctx)).toEqual({
      kind: "stop",
      reason: "unsupported_version",
    });
  });

  it("an unknown 1.1 type is still ignored, not a fault", () => {
    expect(decodeMessage("session_ended", message({ type: "session_ended" }), ctx).kind).toBe("ignored");
  });
});

describe("the routing-status store (AD-7 §5.2)", () => {
  const status = (recordId: string, over: Partial<RouteStatus> = {}): RouteStatus => ({
    requestKind: "transaction",
    recordId,
    status: "completed",
    at: "2026-11-24T10:00:00.000Z",
    code: null,
    ...over,
  });

  it("keeps the newest first, one per record, and at most MAX_KEPT", () => {
    const store = createRouteStatusStore();
    let notified = 0;
    store.subscribe(() => (notified += 1));
    for (let i = 0; i < MAX_KEPT + 2; i++) store.accept(status(`rec-${i}`));
    store.accept(status("rec-6", { status: "failed" })); // a repeat never replaces a terminal status
    expect(store.getSnapshot().map((s) => s.recordId)).toEqual(["rec-6", "rec-5", "rec-4", "rec-3", "rec-2"]);
    expect(notified).toBe(MAX_KEPT + 2);
    store.clear();
    expect(store.getSnapshot()).toEqual([]);
  });
});

describe("the T6 hook (AD8-Q9)", () => {
  it("is off by default, so no timing state exists", () => {
    expect(T6_ENABLED).toBe(false);
    recordT6Sample(1, 10);
    recordT6Render(20);
    expect((window as Window & { __t6?: unknown }).__t6).toBeUndefined();
  });
});
