import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadConfig } from "../../src/config/config.js";
import type { HandoffClient, HandoffOutcome } from "../../src/observations/handoffClient.js";
import { createHandoffRunner } from "../../src/observations/handoffRunner.js";
import { captureLogger, silentLogger } from "../helpers/server.js";

// Phase 3.4-S (S-4): the runner that drives the handoff inside the backend, and
// the configuration that keeps it OFF by default. No database and no network.

function fakeClient(outcomes: HandoffOutcome[]): HandoffClient & { started: number; calls: number } {
  let calls = 0;
  let started = 0;
  return {
    get started() {
      return started;
    },
    get calls() {
      return calls;
    },
    async start() {
      started += 1;
    },
    async runOnce() {
      const outcome = outcomes[Math.min(calls, outcomes.length - 1)]!;
      calls += 1;
      if (outcome === undefined) throw new Error("no outcome");
      return outcome;
    },
    counters: () => ({}) as never,
    position: () => 0,
  };
}

const ENV = {
  INFERENCE_URL: "http://inference:8000",
  AUTH_MODE: "oidc",
  OIDC_ISSUER_URL: "https://idp.example.test",
  OIDC_CLIENT_ID: "cbdc",
  OIDC_CLIENT_SECRET: "s",
  OIDC_REDIRECT_URI: "http://localhost:8080/api/v1/auth/callback",
  SESSION_COOKIE_SECRET: "x".repeat(32),
};

describe("OBSERVATIONS_HANDOFF is off by default and refuses an incomplete setup", () => {
  it("is off without the variable, and off when set to off", () => {
    const off = loadConfig({ ...ENV, OBSERVATIONS_URL: "http://ingestion:8300" });
    assert.equal(off.observations?.handoff, false);
    const explicit = loadConfig({ ...ENV, OBSERVATIONS_URL: "http://ingestion:8300", OBSERVATIONS_HANDOFF: "off" });
    assert.equal(explicit.observations?.handoff, false);
    // With no OBSERVATIONS_URL at all there is no observation config at all.
    assert.equal(loadConfig(ENV).observations, undefined);
  });

  it("is on only with the ingestion origin and a database", () => {
    const on = loadConfig({
      ...ENV,
      OBSERVATIONS_URL: "http://ingestion:8300",
      OBSERVATIONS_HANDOFF: "on",
      DATABASE_URL: "postgresql://u@localhost:5432/d",
    });
    assert.equal(on.observations?.handoff, true);

    assert.throws(
      () => loadConfig({ ...ENV, OBSERVATIONS_HANDOFF: "on", DATABASE_URL: "postgresql://u@localhost:5432/d" }),
      /OBSERVATIONS_HANDOFF=on requires OBSERVATIONS_URL/,
    );
    assert.throws(
      () => loadConfig({ ...ENV, OBSERVATIONS_URL: "http://ingestion:8300", OBSERVATIONS_HANDOFF: "on" }),
      /requires DATABASE_URL/,
    );
    assert.throws(
      () => loadConfig({ ...ENV, OBSERVATIONS_URL: "http://ingestion:8300", OBSERVATIONS_HANDOFF: "yes" }),
      /must be "on" or "off"/,
    );
  });
});

describe("the handoff runner", () => {
  it("loads the durable position once, then runs one pass per tick", async () => {
    const client = fakeClient([{ kind: "empty", position: { after: 0, next: 0 } }]);
    const runner = createHandoffRunner({ client, logger: silentLogger, intervalMs: 60000 });
    await runner.start();
    await runner.start();
    assert.equal(client.started, 1, "start is idempotent");
    await runner.tick();
    await runner.tick();
    assert.equal(runner.passes(), 2);
    runner.stop();
    runner.stop();
  });

  it("never runs two passes at once", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let concurrent = 0;
    let peak = 0;
    const client: HandoffClient = {
      async start() {},
      async runOnce() {
        concurrent += 1;
        peak = Math.max(peak, concurrent);
        await gate;
        concurrent -= 1;
        return { kind: "empty", position: { after: 0, next: 0 } };
      },
      counters: () => ({}) as never,
      position: () => 0,
    };
    const runner = createHandoffRunner({ client, logger: silentLogger });
    const first = runner.tick();
    const second = runner.tick();
    release();
    await Promise.all([first, second]);
    assert.equal(peak, 1, "the second tick was skipped, not queued");
    assert.equal(runner.passes(), 1);
  });

  it("logs a refusal, an unavailable producer and an unacknowledged page, rate-limited, and never throws", async () => {
    const captured = captureLogger();
    let at = 0;
    const client: HandoffClient = {
      async start() {},
      async runOnce() {
        throw new Error("boom");
      },
      counters: () => ({}) as never,
      position: () => 0,
    };
    const runner = createHandoffRunner({ client, logger: captured.logger, now: () => at });
    await runner.tick();
    await runner.tick();
    assert.equal(captured.entries().length, 1, "rate limited to one line per interval");
    at += 60000;
    await runner.tick();
    assert.equal(captured.entries().length, 2);
    assert.equal(runner.passes(), 0, "a throwing pass is not counted as a pass");

    const refused = createHandoffRunner({
      client: fakeClient([{ kind: "refused", reason: "position_gap" }]),
      logger: captured.logger,
      now: () => at,
    });
    await refused.tick();
    const unacknowledged = createHandoffRunner({
      client: fakeClient([
        { kind: "delivered", received: 2, accepted: 0, position: { after: 0, next: 2 }, acknowledged: false },
      ]),
      logger: captured.logger,
      now: () => at,
    });
    await unacknowledged.tick();
    const messages = captured.entries().map((e) => String(e.msg));
    assert.ok(messages.some((m) => m.includes("refused")));
    assert.ok(messages.some((m) => m.includes("not acknowledged")));
  });
});
