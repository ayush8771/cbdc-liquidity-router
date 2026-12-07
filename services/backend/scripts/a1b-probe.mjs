// Phase 3.6-S, item 4: instrument the exact sequence the A1b replay test performs, and print the
// transaction ids and the snapshot xmin at each step, so the cause of its intermittent failure is
// observed rather than inferred.
//
//   cd services/backend && DATABASE_URL=... node scripts/a1b-probe.mjs
//
// It reads and writes only "ObservationEvent" and the probe's own scratch rows, on a database the
// caller provides -- use a disposable one. It changes NO test and NO production code.
//
// It lives here, not in infra/scripts, because it imports @prisma/client.
//
// What it is checking: src/observations/replayStore.ts delivers a row only when
// `commitXid < pg_snapshot_xmin(pg_current_snapshot())`. xmin is the oldest XID still RUNNING in
// the whole cluster. The A1b test's comment asserts that writer A "reserves a sequence value
// before it has an XID" -- if `nextval` in fact assigns a real XID, A pins xmin below B's commit
// XID and B must be withheld, which is the `empty` the failing assertion reports.

import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required (use a disposable database).");
  process.exit(2);
}
const prisma = new PrismaClient({ datasourceUrl: url });

const one = async (sql) => (await prisma.$queryRawUnsafe(sql))[0];
const xmin = async () => (await one(`SELECT pg_snapshot_xmin(pg_current_snapshot())::text AS v`)).v;

function uuid() {
  return crypto.randomUUID();
}

async function insertCommitted(subject) {
  const id = uuid();
  await prisma.$executeRawUnsafe(
    `INSERT INTO "ObservationEvent" ("eventId","subject","sourceId","payloadHash","envelope")
     VALUES ($1::uuid, $2, 'synthetic.fx', 'h', '{}'::jsonb)`,
    id,
    subject,
  );
  const row = await one(`SELECT seq::text AS seq, "commitXid"::text AS xid FROM "ObservationEvent" WHERE "eventId" = '${id}'::uuid`);
  return { id, ...row };
}

try {
  await prisma.$executeRawUnsafe(`DELETE FROM "ObservationEvent"`);
  console.log(`xmin before anything:            ${await xmin()}`);

  // --- step 1: writer A opens a transaction and calls nextval, exactly as A1b does.
  let release = () => {};
  const parked = new Promise((r) => (release = r));
  let aXidAfterNextval = "unknown";
  let reserved = "unknown";

  const aTx = prisma.$transaction(async (tx) => {
    const [r] = await tx.$queryRawUnsafe(`SELECT nextval('"ObservationEvent_seq_seq"') AS reserved`);
    reserved = r.reserved.toString();
    // THE question: does A hold a real XID at this point, before it has inserted anything?
    const [x] = await tx.$queryRawUnsafe(
      `SELECT coalesce(pg_current_xact_id_if_assigned()::text, 'NONE') AS xid`,
    );
    aXidAfterNextval = x.xid;
    await parked;
    await tx.$executeRawUnsafe(
      `INSERT INTO "ObservationEvent" ("seq","eventId","subject","sourceId","payloadHash","envelope")
       VALUES ($1::bigint, $2::uuid, 'GBP/PHP', 'synthetic.fx', 'h', '{}'::jsonb)`,
      reserved,
      uuid(),
    );
  });

  await new Promise((r) => setTimeout(r, 150));
  console.log(`A reserved seq:                  ${reserved}`);
  console.log(`A's XID after nextval only:      ${aXidAfterNextval}   <= "NONE" is what A1b assumes`);
  console.log(`xmin while A is parked:          ${await xmin()}`);

  // --- step 2: writer B inserts and commits, as A1b's persistEvent(db, late) does.
  const b = await insertCommitted("GBP/PHP");
  const xmNow = await xmin();
  console.log(`B committed: seq=${b.seq} commitXid=${b.xid}`);
  console.log(`xmin after B committed:          ${xmNow}`);

  const deliverable = BigInt(b.xid) < BigInt(xmNow);
  console.log(`\nB deliverable now (commitXid < xmin)? ${deliverable ? "YES -> A1b passes" : "NO  -> A1b reads empty and FAILS"}`);
  if (!deliverable) {
    console.log(
      `  because A holds running XID ${aXidAfterNextval}, which pins xmin at or below B's ${b.xid}.`,
    );
  }
  console.log(`seq inversion present? ${BigInt(reserved) < BigInt(b.seq) ? "YES (A's seq is lower)" : "NO (A lost the race for the lower seq)"}`);

  release();
  await aTx;
  console.log(`xmin after A committed:          ${await xmin()}`);
} finally {
  await prisma.$disconnect();
}
