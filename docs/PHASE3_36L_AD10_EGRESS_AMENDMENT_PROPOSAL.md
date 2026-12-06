# Proposed AD-10 §3.5.2 — a second egress instance for `govuk.bank_holidays`

**Status: `[GRANTED, 6 December 2026 — Z-1. §3.5.2 including G-E8 is now part
of `docs/PHASE3_AD10_THREAT_MODEL.md`, and S5 is IMPLEMENTED. A-1, A-3 and A-4
ADOPTED; A-2 VERIFIED and answered. The section 3.5.2 text is still UNAPPROVED as an AD-10 amendment,
and nothing is implemented.]` v1.1, 6 December 2026.** No code, Compose file,
allowlist, flag or test changed. **No request has been made to `www.gov.uk`.** Branch `feature/phase3-target-b`. Prepared under **D-26**: **no
independent human review exists, and D-20 is NOT satisfied.**

Prepared under the owner's **D-7** of 6 December 2026, which approved the
**separate proxy design** (**G-2**, **L-G6**) and directed that this amendment
be prepared. **D-7's approval is of the design; this document is the
architecture-record change it requires, and it is itself unapproved.** It
**blocks S5** of 3.6-L-partial, and therefore blocks the allowlist.

Authority for the scope: `docs/PHASE3_GATE3_GOVUK_DECISION_PACK.md` v1.2 §2,
§3 (**L-G1 to L-G8**) and §5 (**S5**).

## 1. Why an amendment is needed at all

AD-10 **§3.5.1** is written for **one adapter and one host**, in terms:

> *"It covers one adapter and one host. Nothing else in the project gains
> outbound reach."*

and its **E-3** says the allowlist is *"**one host**,
`data-api.ecb.europa.eu`"*. A second source cannot be admitted without either
**contradicting §3.5.1** or **adding a section**. **G-2 chose the second**, so
§3.5.1 stays **literally true and unmodified** and its **22/22** and **23/23**
evidence runs stay valid as recorded. That is the whole point of the separate
instance, and it is the reason this is an addition rather than an edit.

## 2. Proposed §3.5.2, as text

> #### 3.5.2 Outbound egress for a second approved provider — SPECIFIED
>
> The owner's Gate 3 decision of 6 December 2026 approves
> `govuk.bank_holidays` (`https://www.gov.uk/bank-holidays.json`) and, by
> **D-7**, a **second, separate** egress instance for it. **§3.5.1 is
> unchanged and its allowlist remains one host.** This section specifies a
> parallel instance with **its own network, its own proxy process and its own
> one-host allowlist**. **No existing control is relaxed, and no service gains
> outbound reach that did not have it.**

| # | Control | Where (proposed) |
|---|---|---|
| **G-E1** | The fetcher runs on a **second** Compose network declared **`internal: true`** — no gateway. Same control as **E-1**, a separate network | `infra/compose.govuk-egress.yaml`, network `govuk_private` |
| **G-E2** | The only service on both networks is a **second instance of the existing `egress_proxy.py`**, `CONNECT` only, port **443** only, everything else `403` and logged. **No proxy code changes**: `--allow` is already `action="append"` and `--bind` already exists | `infra/ecb_fetch/egress_proxy.py`, unmodified |
| **G-E3** | The allowlist is **one host, `www.gov.uk`**. No other GOV.UK host and no other path. The **ECB instance's allowlist is untouched**, so neither instance can reach the other's host | the second instance's `--allow`; the registry record's `egress_allowlist` |
| **G-E4** | The proxy **tunnels bytes and cannot read them**; the client verifies the provider's certificate itself (**T-7**, outbound TLS verification mandatory, never disabled) | as **E-4** |
| **G-E5** | **Redirects are never followed.** A 3xx reaches the adapter as a status and is refused `redirect_not_allowed`. A redirect off the allowlisted host is refused by **G-E1 and G-E2**, not by the client's goodwill | as **E-5** |
| **G-E6** | **No proxy variable** in the fetcher's environment and **no credential**: the interface is keyless (**V-6**) | asserted by **G-E7** |
| **G-E7** | **Live evidence**: a new check in the shape of `infra/ecb_fetch/egress_check.py`, run inside `govuk_private` — the proxy reachable; **direct outbound impossible to off-list hosts and to the allowlisted host itself**; a plain `GET` refused; ports 80 and 22 refused; a control proxy with a neutral allowlist admitting what it names; no proxy variable; no credential | a new `infra/govuk_fetch/egress_check.py` or an equivalent |
| **G-E8** | **Cross-host confinement, asserted in both directions.** Each instance's off-list set **names the other instance's allowlisted host**, so each proves it **cannot reach the other provider** — which is the whole point of separate instances and was **unasserted** before (§6.1). Three assertions per instance: **direct outbound to the other host is impossible**, **`CONNECT` to it is refused `403`**, and **the instance's own host is still admitted through its own proxy** (so a mis-set allowlist cannot pass by refusing everything) | the GOV.UK check's `OFF_LIST` gains `data-api.ecb.europa.eu`; the ECB check's `OFF_LIST` gains `www.gov.uk`, in `infra/ecb_fetch/egress_check.py` |

> **Scope limits, stated so they are not read as more than they are.** A
> **standalone** Compose file: it extends no existing stack, adds no service to
> one, publishes no port, mounts no project file but the scripts it runs and the
> adapter package read-only, and touches no database, token or secret. The
> **D-24 defaults are unchanged**. It is **not** a general egress policy, and
> **AD10-D1's B-4 network design stays open**.

## 3. What G-E7 deliberately does not do

It does **not** contact GOV.UK to prove the allowed path — the same choice
**§3.5.1** made. The allowed path is a property of the proxy, proved against a
**control proxy with a neutral allowlist** inside the private network. **Any
real contact with `www.gov.uk` needs the 3.6-L-partial implementing
authorization, which does not exist**, and under **D-9** the first such fetch is
**evidence-gathering, not confirmation**.

**One asymmetry to state rather than discover:** §3.5.1's **E-7** proves direct
outbound is impossible *to the allowlisted host itself*, which is only
meaningful because the host resolves. `www.gov.uk` likewise resolves, so
**G-E7's equivalent check is meaningful and must be included**, not skipped.

## 4. The consistency question, recorded not buried

`www.gov.uk` is a **general-purpose website**, which is part of why **K-5 was
refused** for `www.ecb.europa.eu`. The owner answered this as **G-3**: *the host
objection is the same; the purposes differ* — a documented **JSON** endpoint,
**no HTML parser to approve**, and **ScrapeGraphAI and C-13 stay unapproved and
unneeded** (**L-G5** forbids scraping outright). **This amendment does not
reopen G-3 and does not weaken the reasoning that refused K-5**; it records that
the two decisions were taken knowingly.

## 5. Decisions needed

| Ref | Decision | Recommendation |
|---|---|---|
| **A-1** | **[ADOPTED as a design decision, 6 December 2026]** Adopt **§3.5.2** as written, as an **addition** leaving §3.5.1 and its evidence literally unmodified | **ADOPT.** It is the cheapest form of the thing **G-2** already chose |
| **A-2** | Is **re-running the ECB checks** (**22/22**, **23/23**) required by this change? | **VERIFIED, 6 December 2026: NO — see §6, which also records a gap the verification found.** Both checks are **instance-scoped by construction** |
| **A-3** | **[ADOPTED — YES]** Does the **second proxy instance share the `egress_proxy.py` source**? | **YES, unmodified.** A fork would double the surface that enforces **CONNECT-only**. A second copy of a security control is a second thing to keep correct |
| **A-4** | **[ADOPTED — YES]** Does `govuk.bank_holidays` get **its own `gate3_decision_ref`** and **its own flag**? | **YES** — **L-G7**. `GOVUK_BANK_HOLIDAYS_ADAPTER`, **inert by default**, with `selected_records(allow_real=False)` **failing closed** |

## 6. A-2 verified — the ECB checks are instance-scoped, and one gap

**Read in the repository, not inferred.** `infra/ecb_fetch/egress_check.py`:

* **`PROXY = os.environ.get("ECB_EGRESS_PROXY", "egress-proxy:8888")`** and
  **`ALLOWED = os.environ.get("ECB_EGRESS_ALLOW", "data-api.ecb.europa.eu")`** —
  every assertion is made **against the proxy it is pointed at**, about **the
  host that proxy allows**. Nothing reads a project-wide allowlist, enumerates
  proxies, counts networks, or asserts that only one egress path exists.
* Its reachability, direct-outbound, `CONNECT`-refusal and port checks all run
  **from inside `ecb_private`** (`infra/compose.ecb-egress.yaml`, network
  `internal: true`, no gateway). A second network cannot change what is
  reachable from inside this one.
* The control-proxy check (§5 of the script) starts **its own** second proxy
  with a neutral allowlist on port 8899, inside the same network. Unaffected.
* The credential scan whitelists `BASE_IMAGE_VARIABLES = {"GPG_KEY", "ECB_EGRESS_ALLOW"}`
  and otherwise trips on `TOKEN`, `SECRET`, `PASSWORD`, `KEY`. A
  `GOVUK_EGRESS_ALLOW` variable would live in **the other** container and
  contains none of those words, so it could not trip this check even if it did.
* `egress-check-service` adds only the **3.7-L S3** assertion that the shipped
  adapter package is mounted in the container the check runs in, keyed on
  `CBDC_S3_SERVICE_CONTAINER=1`. Also instance-scoped.

**A-2 answer: NO re-run is required.** Neither the **22/22** nor the **23/23**
record is invalidated by a second, separate instance, and both stay valid as
recorded.

### 6.1 The gap the verification found — G-E8, for the implementing authorization

`OFF_LIST = ("data.ecb.europa.eu", "example.com", "pypi.org", "1.1.1.1")`.
**`www.gov.uk` is not in it**, and after a second instance exists, *"the ECB
tunnel cannot reach GOV.UK"* would be an **unasserted** claim — exactly the
class of silent assumption §6's verification exists to prevent.

**G-E8 is now a control in §3.5.2**, not a suggestion: the cross-host tests are
part of the specification, and an instance without them does not meet it.

**This is still a code change to a check script, and it is NOT made here.** It
belongs to the implementing authorization. Two consequences the owner should
decide knowingly:

* **Adding `www.gov.uk` to the ECB check's `OFF_LIST` re-runs that check by
  necessity.** So **A-2's "no re-run required" is true of the amendment and
  false of G-E8**, and the two must not be conflated. The counts move from
  **22 to 25** and **23 to 26** (three G-E8 assertions each); **the existing
  22/22 and 23/23 records stay valid as the evidence for the configuration they
  were taken on**, and the new runs are additional records, not corrections.
* **`OFF_LIST` membership must not be read as "this host is forbidden
  everywhere."** It means *this instance cannot reach it*. The ECB instance
  refusing `www.gov.uk` is the assertion; the GOV.UK instance admitting it is
  the design. **A reader seeing `www.gov.uk` in an off-list must not conclude
  the project cannot reach it**, and the check's own output should say which
  instance it ran in — the 3.7-L S3 lesson, where a check that did not name its
  container proved less than it appeared to.

## 7. Status — GRANTED and IMPLEMENTED

**Z-1 was granted on 6 December 2026.** §3.5.2, **including G-E8**, is written
into `docs/PHASE3_AD10_THREAT_MODEL.md` between §3.5.1 and §3.6, and **S5 is
implemented**: `infra/compose.govuk-egress.yaml` plus the cross-host derivation
in `infra/ecb_fetch/egress_check.py`. Evidence and limitations are in
`docs/PHASE3_36L_PARTIAL_PROGRESS.md` §2.

**What the grant did not do:** **no host was added to the ECB instance's
allowlist** — the GOV.UK host is allowed on **its own** instance only — and
**no request to `www.gov.uk` is permitted**: **Z-6** stands, and the GOV.UK
stack carries **no fetch service at all**. **S5 needs this amendment approved *and*
the 3.6-L-partial implementing authorization**; **Gates 1 and 4 stay CLOSED**,
**Gate 2 authorizes no knowledge write** (its **O-2**), and **D-20 is NOT
satisfied**.
