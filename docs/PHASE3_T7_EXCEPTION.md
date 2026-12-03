# AD-6 T-7 — the narrow protected-path exception for Phase 3.2

**Status: v1.0, 3 December 2026.** Recorded under **D-26** on branch `feature/phase3-target-b`.
**T-7 is not disabled, no branch is whitelisted and no protected path is removed.** This record
names **six exact files**, each with the approved decision that authorizes it, and nothing else.
All four capability gates remain **CLOSED**.

## 1. Why this record exists

`e2e/p3_safeguards.py protected` (AD-6 **T-7**) compares the working tree with the approved Phase 2
baseline **`28da68f`** and fails on any change inside a protected path. It first ran on this branch
on **3 December 2026**, when the `phase3-observations` workflow's push trigger was extended to it,
and reported six changes. **All six predate the Phase 3.4 work** — they are Phase 3.2 commits
`c039c42`, `fa10b68`, `d8ea128`, `35bc876` and `9186ecf` — and each is authorized by **D-27** or
**D-28**. The guard had no way to express "authorized modification", so the authorization existed
in the decision records but not in the check. That is the gap this record closes.

## 2. The six files, their authorization, and the verified content of each change

### 2.1 Additions — `AUTHORIZED_ADDITIONS`

| File | Authorized by | Verified content |
|---|---|---|
| `contracts/fixtures/app/auth/302_login_redirect.json` | **D-27 §7**, the contract-checker row: *"three fixtures were added from the live run"* | A captured `302` response for `GET /api/v1/auth/login`, which the approved **contract v0.5 §3** defines |
| `contracts/fixtures/app/auth/302_callback_signed_in.json` | **D-27 §7**, same row | A captured `302` for `GET /api/v1/auth/callback` (contract v0.5 §3) |
| `contracts/fixtures/app/auth/204_logout.json` | **D-27 §7**, same row | A captured `204` for `POST /api/v1/auth/logout` (contract v0.5 §3) |

D-27's header approves `docs/PHASE2_API_CONTRACT_V05.md` **in the same act** and calls it a
prerequisite of implementation, so the three operations these fixtures cover are approved contract
surface, not new surface.

### 2.2 Modifications — `AUTHORIZED_MODIFICATIONS`

| File | Authorized by | Verified content of the diff against `28da68f` |
|---|---|---|
| `services/backend/src/routes/auth.ts` | **D-28 §3 table**: *"`authMe` no longer defaults its mode parameter to `dev`; the mode is always passed from the app."* | Exactly that: `authMe` becomes `(authMode: "dev" \| "oidc") => RequestHandler` and the response field `authMode: "dev"` becomes `authMode`. **+4 / −3 lines, no route added, no behaviour beyond the mode.** |
| `services/backend/src/routes/health.ts` | **D-28 §3 table**: *"`healthCheck` takes the active mode instead of emitting the literal `dev`."* | Exactly that: a third parameter and the same literal-to-variable change. **+8 / −2 lines.** |
| `contracts/openapi/app.v1.yaml` (**DRAFT**, non-normative) | **D-28 §3 table** for `Health.authMode` and `Me.authMode` (`const: dev` → `enum: [dev, oidc]`), and **D-27 §7** with **contract v0.5 §3** for the three auth operations and the `sessionCookie` scheme | The two `authMode` enums, the three auth paths and the session-cookie security scheme that contract v0.5 §3 defines. The file stays **DRAFT and non-normative** (D-27 §2) |

**One residual, stated rather than hidden.** D-28 §3 also says *"Any other contract change: not
authorized. v0.5 §9 is confined to the two `authMode` fields."* That sentence bounds **D-28's own**
scope. The three auth operations in the DRAFT OpenAPI file are **D-27's**, through contract v0.5
§3 and D-27 §7's checker fix, which presupposes those operations are declared. **No document
itemizes the OpenAPI edit as a protected-path exception**, which is why it is itemized here. If the
owner reads D-27 more narrowly, the correction is to move those path declarations out of
`contracts/openapi/app.v1.yaml` — not to relax T-7.

## 3. How the exception is kept narrow

- **Two separate allowlists**, both **exact file paths**: `AUTHORIZED_ADDITIONS` (a file an approved
  document authorizes **adding**) and `AUTHORIZED_MODIFICATIONS` (a file it authorizes
  **modifying**). Each entry carries its decision reference in the source.
- **Neither list permits the other's status.** Adding a file from the modification list fails;
  modifying a file from the addition list fails — the existing control on
  `event_payload_hash.v1.json` is unchanged.
- **A deletion, a rename or a type change is never authorized** by either list.
- **No directory, prefix or glob is accepted**, enforced by a test.
- **A neighbour of an authorized file is still protected**, enforced by a test
  (`routes/auth2.ts`, `routes/health.tsx`, `openapi/engine.v1.yaml`,
  `fixtures/app/auth/500_other.json` all still fail).
- Every protected path, the baseline commit and the rest of T-7's logic are **unchanged**.

## 4. What this record does not do

It does not authorize any new change to a protected path, does not alter AD-6, does not pass a
gate, and does not touch Phase 3.4's own work — no Phase 3.4 commit changed a protected file, which
is why none appears above.
