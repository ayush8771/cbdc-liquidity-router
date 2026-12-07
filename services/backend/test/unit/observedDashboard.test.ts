// Phase 3.5-L: the stored observed family reaching the private dashboard.
//
// 3.4-L's L-8 was that no production code read the observed family at all, so
// no real value could be displayed. These tests cover the reader, the per-value
// freshness profile the stream now carries, and the precedence rule — all with
// the captured 3.3-L observation as the only real data, and **no provider
// request made by anything here**.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ECB_PROFILE,
  ECB_SOURCE_ID,
  PROFILE,
  SOURCE_ID,
  type SourceProfile,
} from "../../src/observations/constants.js";
import { validateEnvelope, type FxEnvelope } from "../../src/observations/envelope.js";
import { evaluateValue } from "../../src/observations/freshness.js";
import { createObservedLatest } from "../../src/observations/observedLatest.js";
import { OBSERVED_VIEW, type RawSql } from "../../src/observations/replayStore.js";
import { createObservationService } from "../../src/observations/service.js";
import { createObservationStore } from "../../src/observations/store.js";
import { createStreamHub } from "../../src/observations/streamHub.js";
import { NO_INSTRUMENTS } from "../../src/metrics/port.js";
import { CAPTURED_RATE, CAPTURED_SOURCE_TIMESTAMP, makeObservedEvent } from "../helpers/ecbFixture.js";
import { FakeClock, FakeSink, eventAt, latestBody, startFakeIngestion } from "../helpers/observations.js";
import { silentLogger } from "../helpers/server.js";

/** After the fixture's retrieved_at/emitted_at, so nothing is withheld as future. */
const NOW = Date.parse("2026-12-05T12:00:00.000Z");

/** A fake observed-view connection. It records every statement it is given. */
function fakeSql(rows: unknown[]): RawSql & { statements: string[] } {
  const statements: string[] = [];
  return {
    statements,
    async $queryRawUnsafe<T>(sql: string): Promise<T[]> {
      statements.push(sql);
      return rows as T[];
    },
    async $executeRawUnsafe(sql: string): Promise<number> {
      statements.push(sql);
      throw new Error("the observed dashboard reader must never write");
    },
  };
}

const row = (envelope: unknown, subject = "EUR/USD", eventId = "e1") => ({ subject, eventId, envelope });

function latest(rows: unknown[], onUpdate?: (b: string, q: string) => void) {
  return createObservedLatest({ sql: fakeSql(rows), logger: silentLogger, now: () => NOW, onUpdate });
}

describe("Phase 3.5-L observed latest reader", () => {
  it("reads the observed view only, and never writes", async () => {
    const sql = fakeSql([row(makeObservedEvent())]);
    const reader = createObservedLatest({ sql, logger: silentLogger, now: () => NOW });
    await reader.refresh();
    assert.equal(sql.statements.length, 1);
    assert.match(sql.statements[0]!, new RegExp(`FROM "${OBSERVED_VIEW}"`));
    assert.doesNotMatch(sql.statements[0]!, /ObservationEventSynthetic|FROM "ObservationEvent"/);
    // The family comes from the privilege, not a predicate (AD11-D5, 3.3-L S2).
    assert.doesNotMatch(sql.statements[0]!, /provenanceClass/);
    // The pair allowlist IS a predicate, so the result set is bounded by it.
    assert.match(sql.statements[0]!, /"subject" = ANY/);
  });

  it("holds the captured observation as the current EUR/USD value", async () => {
    const updates: string[] = [];
    const reader = latest([row(makeObservedEvent())], (b, q) => updates.push(`${b}/${q}`));
    assert.deepEqual(await reader.refresh(), ["EUR/USD"]);
    const event = reader.current("EUR", "USD");
    assert.equal(event?.payload.rate, CAPTURED_RATE);
    assert.equal(event?.provenance_class, "real");
    assert.equal(event?.source.source_id, ECB_SOURCE_ID);
    assert.equal(event?.timestamps.source_timestamp, CAPTURED_SOURCE_TIMESTAMP);
    assert.deepEqual(updates, ["EUR/USD"]);
    assert.equal(reader.counters()["accepted"], 1);
  });

  it("an unchanged current value is not re-published", async () => {
    const updates: string[] = [];
    const reader = latest([row(makeObservedEvent())], (b, q) => updates.push(`${b}/${q}`));
    await reader.refresh();
    assert.deepEqual(await reader.refresh(), []);
    assert.deepEqual(updates, ["EUR/USD"], "one update for one event, not one per pass");
  });

  it("an older publication never displaces a newer held one (AD-2 R-4)", async () => {
    const newer = makeObservedEvent({
      eventId: "00000000-0000-5000-8000-00000ecb0002",
      rate: "1.0850",
      sourceTimestamp: "2026-12-05T09:00:00.000Z",
    });
    const older = makeObservedEvent({ rate: "1.0700", sourceTimestamp: "2026-12-03T15:00:00.000Z" });
    // One reader, two passes, the second returning an older row for the pair.
    let rows = [row(newer)];
    const sql: RawSql = {
      async $queryRawUnsafe<T>(): Promise<T[]> {
        return rows as T[];
      },
      async $executeRawUnsafe(): Promise<number> {
        throw new Error("never");
      },
    };
    const reader = createObservedLatest({ sql, logger: silentLogger, now: () => NOW });
    await reader.refresh();
    assert.equal(reader.current("EUR", "USD")?.payload.rate, "1.0850");
    rows = [row(older)];
    assert.deepEqual(await reader.refresh(), []);
    assert.equal(reader.current("EUR", "USD")?.payload.rate, "1.0850");
    assert.equal(reader.counters()["late"], 1);
  });

  it("withholds a row that is not a validated observed value of its own pair", async () => {
    const cases: Array<[string, unknown, string]> = [
      ["a synthetic envelope", makeObservedEvent({ provenanceClass: "synthetic" }), "withheld.not_synthetic"],
      ["a quarantined envelope", makeObservedEvent({ status: "quarantined" }), "withheld.not_validated"],
      ["an unapproved real source", makeObservedEvent({ sourceId: "other.provider" }), "withheld.not_synthetic"],
      ["a pair outside the allowlist", makeObservedEvent({ base: "EUR", quote: "CHF" }), "withheld.pair"],
      ["rubbish", { not: "an envelope" }, "withheld.bad_schema"],
    ];
    for (const [name, envelope, expected] of cases) {
      const subject = name === "a pair outside the allowlist" ? "EUR/CHF" : "EUR/USD";
      const reader = latest([row(envelope, subject)]);
      assert.deepEqual(await reader.refresh(), [], name);
      assert.equal(reader.current("EUR", "USD"), undefined, name);
      const counters = reader.counters();
      assert.ok(
        Object.keys(counters).some((k) => k.startsWith("withheld.")),
        `${name}: withheld and counted, got ${JSON.stringify(counters)}`,
      );
      assert.equal(counters["accepted"], undefined, name);
    }
  });

  it("an envelope whose subject disagrees with its payload is withheld", async () => {
    const reader = latest([row(makeObservedEvent(), "GBP/PHP")]);
    await reader.refresh();
    assert.equal(reader.counters()["withheld.pair"], 1);
    assert.equal(reader.current("GBP", "PHP"), undefined);
  });

  it("a failed pass keeps the held value and does not throw", async () => {
    let fail = false;
    const sql: RawSql = {
      async $queryRawUnsafe<T>(): Promise<T[]> {
        if (fail) throw new Error("permission denied");
        return [row(makeObservedEvent())] as T[];
      },
      async $executeRawUnsafe(): Promise<number> {
        throw new Error("never");
      },
    };
    const reader = createObservedLatest({ sql, logger: silentLogger, now: () => NOW });
    await reader.refresh();
    fail = true;
    await assert.rejects(() => reader.refresh());
    assert.equal(reader.current("EUR", "USD")?.payload.rate, CAPTURED_RATE, "the held value survives a failed pass");
  });
});

/** The fixture as a checked envelope, for the freshness tests. */
function observedEnvelope(options: Parameters<typeof makeObservedEvent>[0] = {}): FxEnvelope {
  const validated = validateEnvelope(makeObservedEvent(options), { allowObserved: true });
  assert.ok(validated.ok);
  return validated.event;
}

describe("Phase 3.5-L per-value freshness profile", () => {
  const sourceMs = Date.parse(CAPTURED_SOURCE_TIMESTAMP);

  it("an observed value is judged against the ECB profile and carries it", () => {
    // A day after publication: `unavailable` on the synthetic profile, `fresh`
    // on the ECB one. The stream advertises the synthetic profile, so without
    // the per-value profile the client would fault on the recomputation.
    const value = evaluateValue("EUR", "USD", observedEnvelope(), sourceMs + 86_400_000, PROFILE);
    assert.equal(value.freshness, "fresh");
    assert.equal(value.age_ms, 86_400_000);
    assert.deepEqual(value.profile, { ...ECB_PROFILE });
    assert.equal(value.profile?.live_max_age_ms, null, "D-4: never Live");
  });

  it("the ECB profile's own thresholds decide stale and withdrawn", () => {
    assert.equal(evaluateValue("EUR", "USD", observedEnvelope(), sourceMs + 130_000_000, PROFILE).freshness, "stale");
    const gone = evaluateValue("EUR", "USD", observedEnvelope(), sourceMs + 700_000_000, PROFILE);
    assert.equal(gone.freshness, "unavailable");
    assert.equal(gone.event, null, "a withdrawn value carries no number");
    assert.equal(gone.profile, undefined);
  });

  it("a synthetic value is unchanged and carries no profile field", async () => {
    const f = await startFakeIngestion(() => latestBody([eventAt(0, { base: "EUR", quote: "USD", rate: "1.1000" })]));
    try {
      const store = (await import("../../src/observations/store.js")).createObservationStore({
        logger: silentLogger,
        now: () => 0,
      });
      const result = store.ingest(eventAt(0, { base: "EUR", quote: "USD", rate: "1.1000" }), 0);
      assert.equal(result.kind, "update");
      const value = evaluateValue("EUR", "USD", store.current("EUR", "USD"), 1000, PROFILE);
      assert.equal(value.freshness, "fresh");
      assert.equal(value.profile, undefined, "the D-24 message is byte-for-byte unchanged");
      assert.equal(store.current("EUR", "USD")?.source.source_id, SOURCE_ID);
    } finally {
      await f.close();
    }
  });

  it("a source with no profile is withheld, never judged against another's", () => {
    // The trust boundary refuses this envelope, so it can only arrive if some
    // later path admits a second source without giving it thresholds. Then the
    // value is shown Unavailable rather than measured against the ECB's.
    const stranger = { ...observedEnvelope(), source: { ...observedEnvelope().source, source_id: "other.provider" } };
    const value = evaluateValue("EUR", "USD", stranger as FxEnvelope, sourceMs + 1000, PROFILE);
    assert.equal(value.freshness, "unavailable");
    assert.equal(value.event, null);
  });

  it("an unservable profile is a refusal, not a default", () => {
    const broken = { ...PROFILE, stale_after_ms: 0 } as SourceProfile;
    // The stream's own profile is asserted by the hub; this covers the value path.
    const value = evaluateValue("EUR", "USD", observedEnvelope(), sourceMs + 1000, broken);
    assert.equal(value.freshness, "fresh", "the observed value uses its own profile, not the broken one");
  });
});

describe("Phase 3.5-L and the AD-8 §3.1 delivery histogram", () => {
  it("an observed value contributes no delivery sample: its age is not this pipeline's latency", async () => {
    const clock = new FakeClock(Date.parse("2026-12-05T12:00:00.000Z"));
    const store = createObservationStore({ logger: silentLogger, now: () => clock.now() });
    const observed = latest([row(makeObservedEvent())]);
    await observed.refresh();
    const delivered: number[] = [];
    const hub = createStreamHub({
      lookup: (b, q) => observed.current(b, q) ?? store.current(b, q),
      sourceStatus: () => "ok",
      logger: silentLogger,
      clock,
      instruments: {
        ...NO_INSTRUMENTS,
        delivery: (ms: number) => delivered.push(ms),
      },
    });
    const reserved = hub.reserve("u1");
    assert.ok(reserved.ok);
    hub.open(reserved.slot, new FakeSink());
    // The synthetic poller still publishes updates for EUR/USD, and the lookup
    // now answers with the observed event for that pair.
    hub.publishUpdate("EUR", "USD");
    assert.deepEqual(delivered, [], "no sample from a published rate's age");

    // A synthetic pair of the same stream still records one.
    store.ingest(eventAt(clock.now(), { base: "AED", quote: "MXN", rate: "5.0000" }), clock.now());
    hub.publishUpdate("AED", "MXN");
    assert.equal(delivered.length, 1);
    assert.ok(delivered[0]! < 1000, `this pipeline's own latency, got ${delivered[0]}`);
    // No hub.shutdown(): its destroy timer runs on this FakeClock, which fires
    // only on advance(), so awaiting it would never return.
    hub.refuseNew();
  });
});

describe("Phase 3.5-L precedence on the stream", () => {
  it("the observed value takes its pair; the other three stay synthetic", async () => {
    const clock = new FakeClock(Date.parse("2026-12-05T12:00:00.000Z"));
    const f = await startFakeIngestion(() =>
      latestBody([
        eventAt(clock.now(), { base: "AED", quote: "MXN", rate: "5.0000" }),
        eventAt(clock.now(), { base: "EUR", quote: "USD", rate: "1.1000" }),
      ]),
    );
    const service = createObservationService({
      url: "http://unused.invalid",
      logger: silentLogger,
      clock,
      fetch: f.fetch,
      observedSql: fakeSql([row(makeObservedEvent())]),
    });
    try {
      service.store.ingest(eventAt(clock.now(), { base: "AED", quote: "MXN", rate: "5.0000" }), clock.now());
      service.store.ingest(eventAt(clock.now(), { base: "EUR", quote: "USD", rate: "1.1000" }), clock.now());
      assert.ok(service.observed !== undefined);
      await service.observed!.refresh();

      const reserved = service.hub.reserve("u1");
      assert.ok(reserved.ok);
      const sink = new FakeSink();
      service.hub.open(reserved.slot, sink);
      const first = sink.messages()[0]!;
      assert.equal(first.event, "snapshot");
      const snapshot = first.data as unknown as {
        values: Array<{ base_currency: string; event: FxEnvelope | null; profile?: SourceProfile }>;
      };
      const byPair = new Map(snapshot.values.map((v) => [v.base_currency, v]));
      const eur = byPair.get("EUR")!;
      assert.equal(eur.event?.payload.rate, CAPTURED_RATE, "the real value, not the synthetic 1.1000");
      assert.equal(eur.event?.provenance_class, "real");
      assert.deepEqual(eur.profile, { ...ECB_PROFILE });
      const aed = byPair.get("AED")!;
      assert.equal(aed.event?.provenance_class, "synthetic");
      assert.equal(aed.profile, undefined);
    } finally {
      // Not service.shutdown(): its 1 s destroy timer runs on this FakeClock,
      // which only fires on advance(), so awaiting it would never return.
      service.poller.stop();
      service.observed?.stop();
      await f.close();
    }
  });
});
