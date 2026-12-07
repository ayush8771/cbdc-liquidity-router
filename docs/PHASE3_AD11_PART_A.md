# AD-11 Part A: `Session` (P-8) and `SecurityEvent` (P-7)

**NOTE — project owner, 3 December 2026 (`docs/PHASE3_3_1_APPROVAL_PACKAGE.md` §11.2).** AD-11 was approved as a whole document on this date. **That approval PRESERVES this document unchanged.** **P-7 and P-8 are not moved, renamed or re-homed**; the §4 role subset and its evidence stay in effect as the **only database enforcement that exists**; the §4.1 column-scoped **E-1** grant and the `Session` `UPDATE`/`DELETE` behaviour stand. **AD11-D1** covers the P-2 to P-6, P-9 and P-10 families only, and **AD11-D2**'s append-only triggers are a **future, additive** control for those families: the P-7 privilege half is already in effect here. **The separate schema, `cbdc_obs_writer`, `cbdc_retention`, the definer functions of AD11-D10 and D15, and every new grant are PROPOSALS — no migration or privilege change is authorized (E-5, E-12).** The **`cbdc_security_log` role** and running the backend integration suite on `cbdc_app` stay **DEFERRED** (deferral **D-9**).


**Status:** **APPROVED by the project owner, 2 December 2026**, for milestone 3.2 only.
**Approved under D-26: no independent human review.** Authorized by `docs/PHASE3_D27_AD10_32_AUTHORIZATION.md`.

`docs/PHASE3_AD11_AUDIT_PERSISTENCE.md` stays **DRAFT v0.3** as a document. This record defines **only**
P-7 and P-8, the two record families milestone 3.2 needs. It approves no other family and no other
decision.

**Why this record exists.** AD-11 v0.3 §3 names P-8 as "session storage" and AD-10 §5.6 grants
`cbdc_app` "SELECT, INSERT, UPDATE and DELETE only on the session table" — but no such table has ever
existed. `services/backend/prisma/schema.prisma` defines `User`, `TransactionRequest`,
`RoutingDecision`, `Allocation`, `Comparison`, `Explanation` and `AuditLog`, and nothing else. P-7 and
P-8 are therefore the **work** of 3.2, not a deferral from it.

## 1. Decisions approved (3.2 scope)

| Decision | Approved scope |
|---|---|
| **AD11-D1** | Physical placement: **same database, same schema** as Phase 2. No separate schema or database in 3.2. |
| **AD11-D2** | Append-only enforcement: **privileges only** in 3.2. No triggers. `SecurityEvent` is INSERT-only for the application roles; nobody but `cbdc_retention` may DELETE. |
| **AD11-D6** | Retention: `Session` **30 days** after `expiresAt`; `SecurityEvent` **1 year**. The retention **job** is milestone 3.7 and is not built here; only the values and the `cbdc_retention` privilege are recorded. Gate 3 may revise both. |
| **AD11-D7** | Security-event and session storage: **as AD-10 §6 and §4**, with the schema below. |
| **AD11-D8** | `action` / `outcome` values: **finalized in this migration** for the security-event family. The Phase 2 `AuditLog` enums are **not** touched, so contract §6 and Q19 are unchanged. |

**Not approved here, unchanged:** AD11-D3, D-4, D-5, D-9, **D-10**, D-11, D-12, D-13, D-14, D-15, and P-1
to P-6, P-9 and P-10. AD-11 as a whole remains an unapproved draft.

## 2. P-8 `Session`

| Column | Type | Rule |
|---|---|---|
| `idSha256` | `char(64)` primary key | **SHA-256 hex of the session id. The id itself is never stored.** A database read therefore yields no usable cookie. |
| `userId` | `text` → `User.id` | `onDelete: Restrict`. The user must already exist (D-27 R8). |
| `createdAt` | `timestamptz(3)` | Start of the absolute lifetime. |
| `lastSeenAt` | `timestamptz(3)` | Updated on each authenticated request; start of the idle window. |
| `expiresAt` | `timestamptz(3)` | `createdAt + 8 h`. Absolute, never extended. |
| `idpIssuer`, `idpSubject` | `text` | The authenticated `(iss, sub)`. Recorded for the audit trail, never trusted for authorization. |

- Indexes: primary key; `expiresAt` (for the 3.7 retention job); `userId` (session listing and revocation).
- **Mutable by design.** This is the one table the application role may UPDATE and DELETE; AD-10 §5.6
  already carves it out of the append-only rule, and contract §6.1 is unaffected because no business
  record is involved.
- A session is valid only while `now < expiresAt` **and** `now - lastSeenAt < 30 min`. Both are checked
  on every request, in the database read, so an expired row can never authenticate.
- Revocation is a `DELETE`. The table is the single owner of session state: there is **no in-process
  session cache**, so a delete is visible to the next reader with no invalidation step.

## 3. P-7 `SecurityEvent`

| Column | Type | Rule |
|---|---|---|
| `id` | `uuid` primary key | |
| `at` | `timestamptz(3)` | |
| `action` | `text` + CHECK | one of the values below |
| `outcome` | `text` + CHECK | `success` or `refused` |
| `userId` | `text`, **nullable** | No foreign key: a refused login has no user, and an erased user must not erase its own refusal record. |
| `idpIssuer`, `idpSubject` | `text`, nullable | Present on login events. |
| `sessionIdSha256` | `char(64)`, nullable | No foreign key: the event must outlive the session row it describes. |
| `requestId` | `text`, nullable | Correlates with the request log. |
| `detail` | `text`, nullable | A fixed reason string. **Never a token, cookie, header, claim set or payload.** |

- `action` ∈ `login`, `logout`, `session_expired`, `session_revoked`, `login_refused_unmapped_subject`,
  `login_refused_state`, `login_refused_nonce`, `login_refused_pkce`, `login_refused_replay`,
  `authz_refused`, `origin_refused`, `csrf_refused`, `rate_limited`.
- Indexes: `at`; `userId`.
- **INSERT-only.** No UPDATE, no DELETE, except `cbdc_retention` past the retention bound.
- **Fail open, and only here** (D-27 C4): a failed insert is logged to stdout with `durable: false` and
  the request, sign-in or sign-out proceeds. Authentication and authorization never fail open.
- No `AuditLog` row is written for any of these, so contract §6 and Q19 are unchanged.

## 4. Roles (AD-10 §5.6, 3.2 subset)

| Role | Privileges |
|---|---|
| `cbdc_owner` | DDL; owns the schema. `migrate` only. |
| `cbdc_app` | SELECT, INSERT on the Phase 2 business and audit tables (**no DELETE**, and no UPDATE except the one column named below); SELECT, INSERT, UPDATE, DELETE on `Session`; **INSERT only** on `SecurityEvent`. |
| `cbdc_retention` | DELETE on `Session` and `SecurityEvent` past retention. Never on a Phase 2 business record. A scheduled job in 3.7; the role is created now, used by nothing. |
| `cbdc_seed` | INSERT, UPDATE on `User`. Development seeding only. |
| Inference | **None** (AD-6 B-5 holds). |

A separate `cbdc_security_log` role is **not** created: with INSERT-only `SecurityEvent` privileges on
`cbdc_app` and no privileged mutation in 3.2 to make atomic, it would add a second connection pool for
no property this milestone needs. AD-10 §5.6's `cbdc_security_log` row therefore stays **unimplemented**,
and reopening it is part of AD10-D14 / AD11-D10, which stay out of scope.

### 4.1 The one column grant, and why `create` is forbidden — APPROVED, 3 December 2026

**Owner approval, bounded.** Column-scoped `UPDATE` of `engineResponse` on exactly the three tables
named below is approved **only** for the existing verbatim-preservation transaction in
`src/db/exactEngineResponse.ts`. It authorizes no other write, no other column, no other table, and
no new use of the grant. Any further UPDATE on a business record remains unapproved.

#### What this grant does NOT guarantee

**Database privileges alone do not make a record write-once.** This must not be read as an
immutability mechanism:

- The grant is enforced per **column**, not per **row** and not per **transaction**. PostgreSQL will
  allow `cbdc_app` to update `engineResponse` on **any** row, at **any** later time, as many times as
  it likes. Nothing in the database restricts it to the insert's own transaction, to a row the caller
  just created, or to a single write.
- What actually keeps the record write-once is the **application code**: the one statement in
  `exactEngineResponse.ts`, issued inside the same `$transaction` as the insert, before any reader can
  observe the row. That is a code property, reviewable only by reading the code, and a future caller
  could rewrite a long-committed `engineResponse` without the database objecting.
- The owner role can alter anything regardless, and `migrate` runs as the owner.
- So append-only for `engineResponse` is a **convention enforced by code and review**, while
  append-only for every other column of these tables, and for the other business tables, is enforced
  by privilege. The two are not the same strength and the distinction is deliberate.
- Genuine write-once enforcement would need something the database checks itself — a trigger refusing
  `UPDATE` once the transaction that inserted the row has committed, a rule keyed on `xmin`, or moving
  the exact-number write into the insert so no `UPDATE` privilege is needed at all. None is in 3.2
  scope; the last is the cleanest and is the one to prefer if this is ever revisited.

The audit trail is unaffected: `AuditLog` keeps **no** UPDATE privilege, so the record of what
happened stays privilege-enforced append-only even though one column of the decision does not.

#### The two findings behind the decision

Running the backend as `cbdc_app` for the first time showed the split as written could not carry the
application. Two things were wrong, and both are now fixed with the **narrowest** change that works;
no privilege was widened beyond this.

1. **`GRANT UPDATE ("engineResponse")` on `RoutingDecision`, `Comparison` and `Explanation`.**
   `src/db/exactEngineResponse.ts` rewrites that one `jsonb` column from text immediately after
   inserting the row, inside the same transaction, because Prisma rounds every double in a `Json`
   field to 16 significant digits and the contract requires the engine's response **verbatim**
   (§3.4, §6.1). Without the grant `POST /transactions` fails with
   `permission denied for table RoutingDecision` and returns 500.
   The grant is **column-scoped**, so this is not a whole-table UPDATE: amounts, corridors,
   policies, statuses, timestamps and foreign keys stay immutable to the application, nothing can be
   deleted, and the verifier asserts both halves — `UPDATE … SET "engineResponse"` is allowed while
   `UPDATE … SET "policy"` and `UPDATE … SET "id"` are refused. The row is still append-only as a
   record: the rewrite happens before any reader can see the row, and it writes the same number more
   precisely rather than changing a fact.

2. **`SecurityEvent` must be written with `createMany`, never `create`.** Prisma compiles `create`
   to `INSERT … RETURNING` every column, which needs SELECT — which INSERT-only deliberately denies.
   The effect was silent: PostgreSQL logged `permission denied for table SecurityEvent`, the
   fail-open path in `src/db/sessions.ts` swallowed it exactly as C4 requires, and every event
   degraded to `durable: false`. A login still succeeded, so nothing looked broken while R8's
   durable evidence was being lost. `createMany` emits a plain INSERT and reads nothing back, so
   INSERT-only stands as approved. This is a constraint on the code, not a relaxation of the role,
   and it is recorded in both `db-roles.sql` and the call site.

The **test** database takes the same split. The backend integration suite cleans up on a separate
privileged fixture connection; the code under test stays on `cbdc_app`.

## 5. Acceptance

Covered by D-27 §6: A-1, A-2, A-3, A-4, O-6, S-1, S-2, S-3, X-1.

Additionally:
- UPDATE or DELETE as `cbdc_app` on a Phase 2 business table **fails**.
- UPDATE or DELETE as `cbdc_app` on `SecurityEvent` **fails**; INSERT succeeds.
- UPDATE and DELETE as `cbdc_app` on `Session` **succeed**.
- A `Session` row whose `expiresAt` has passed, or whose `lastSeenAt` is older than the idle window,
  does not authenticate even though the row is still present.

### 5.1 Evidence, 3 December 2026

Measured against a live PostgreSQL 18.6 with the migrations and `db-roles.sql` applied, with the
backend connecting as `cbdc_app` (`DATABASE_URL_FILE=/run/secrets/database_url_app`):

- `npm run db:roles:verify` — **25/25 privilege checks as specified, RESULT: OK.** It now also
  covers the column grant and proves it did not widen (§4.1).
- `pg_stat_activity` shows a `cbdc_app` connection for the backend. Before this change it showed
  only the owner `cbdc`, so none of these guarantees constrained the application.
- A real end-to-end login wrote `security event … durable: true`, and the row is present in
  `SecurityEvent`. No `permission denied` appears in the PostgreSQL log.
- `POST /api/v1/transactions` returns **201** and writes `TransactionRequest`, `RoutingDecision`,
  `Allocation` and `AuditLog`.
- The verbatim-response property still holds under the column grant: the 201 body and a later
  `GET /api/v1/transactions/{id}` are **identical in every value**, including floats carried to 16
  and 17 significant digits (`0.9999999996669278`, `0.0000999216572381556`), and the stored `jsonb`
  matches them exactly. The two JSON documents differ only in key order, which the contract never
  constrained.
- CI enforces all of this per run: `.github/workflows/phase3-oidc-smoke.yml` asserts a `cbdc_app`
  connection exists and runs `db:roles:verify` against the live database.

Not covered: `cbdc_retention` is still used by nothing (3.7), and the test database's split is
asserted by the verifier rather than by the backend integration suite, which still runs on the
owner connection.

## 6. Sign-off

- [x] Project owner (Ayush), 2 December 2026, under D-26: no independent human review.
- [x] Project owner (Ayush), **3 December 2026**: the bounded column-scoped `UPDATE ("engineResponse")`
      exception in §4.1, for the existing verbatim-preservation transaction only, with the limits of
      privilege-based immutability recorded in §4.1. Under D-26: no independent human review.
- [ ] Dev A, Dev D review — not obtainable under D-26, not claimed.
