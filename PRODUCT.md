# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user is the project's own researcher/operator: a single technical owner driving
the routing engine — running simulated transactions, comparing routing policies side by side,
and inspecting simulated bridge liquidity, congestion and corridor state. Density and
precision beat explanation; this person already knows the domain and the model's limits.

Secondary audiences exist in the auth model (`viewer` and `analyst` roles, where a viewer is
not offered the experimental policy), but design decisions are made for the researcher.

## Product Purpose

The CBDC Liquidity Router is a research prototype that routes a cross-border CBDC transaction
across feasible bridge venues, allocating the amount while accounting for available liquidity,
congestion, cost and risk. The web interface (`services/web/`, Phase 2) is the front end over
that engine: submit a simulated transaction, see the resulting allocation and its explanation,
compare policies, browse decision history, and inspect network reference data and simulated
bridge state.

Success is an interface that reports what the research actually measured — exact allocations,
provenance and limitations — without overstating any of it.

## Positioning

Allocation under capacity, not venue selection. The engine splits a single transaction across
venues subject to per-venue liquidity, with feasibility coming only from a deterministic
knowledge base, and with an inference-time capped-simplex projection that keeps allocations
inside real capacity. The UI's position follows from that: it shows the split and its
provenance rather than naming a winner.

## Operating Context

- Three services: a Python RL engine (`src/`, Major Phase 1), a backend API
  (`services/backend/`), and this React web frontend (`services/web/`). Phase 3
  (`services/ingestion/`) is synthetic-only and local-only.
- Routes in place: Dashboard (`/`), History (`/transactions`), Transaction detail
  (`/transactions/:id`), New transaction / Transfer Simulation (`/transactions/new`),
  Network (`/network`), Bridge monitor (`/bridges`), Compare policies (`/compare`,
  `/compare/:id`), Sign-in (`/sign-in`), plus pending-screen placeholders.
- Data mode is chosen by `VITE_API_MODE`: unset means live, `preview` renders seeded
  illustrative data from `src/preview/` and never calls the API.
- Connected screens currently render their live version only from 1024px; below that several
  routes still show earlier placeholders or the pre-integration version.
- `services/web/README.md` is the authoritative per-screen record of what is built, what is
  connected, and what is deliberately absent. `docs/PHASE2_API_CONTRACT.md` v0.4 is the
  normative API contract and is still DRAFT.

## Capabilities and Constraints

Non-negotiable product truth for all future design work:

- **All routing is simulated.** No real CBDC transfers, settlement, custody or live liquidity
  are implied anywhere in the interface.
- **Each backend request produces one atomic routing decision**, with no liquidity carry-over
  between requests.
- **Mandatory provenance and policy labels stay visible and are never reworded or softened
  for aesthetics** (`src/lib/labels.ts`, arch §5.3): Simulated, User-supplied state,
  Experimental, Placeholder weights, Default (waterfall), Synthetic venue, and the persistent
  dev-auth banner. Preview screens additionally carry "Preview data — illustrative, not from
  the API".
- **No winner, ranking or "best policy" claim.** The research does not show PPO beating the
  liquidity-aware waterfall on reward, and PPO is not liquidity-aware without the projection.
  Compare shows policies side by side in the order chosen, with the API's own note.
- **Contract-bound fields only.** A screen may show only fields the API contract defines.
  Deliberately absent, and to stay absent: routed-value (USD) totals, activity over time,
  separate sender/receiver columns, free-text search, a status filter, and live
  liquidity/congestion on the network page.
- **Responsiveness:** Dashboard and Transfer Simulation must be responsive. The existing
  width restrictions on the other routes remain unchanged until a route is explicitly
  redesigned.
- Reward weights are placeholders (all λ = 1.0) and must be labelled as such.
- `ppoProjected` is disabled; the OpenAPI files remain DRAFT.

## Brand Commitments

Name: **CBDC Liquidity Router**. Typefaces already committed in the build: Inter and
Playfair Display (`@fontsource`). Design tokens, shared UI components and the app shell
(sidebar, mobile menu, dev-auth banner) are in place. Voice is factual and
non-promotional — it reports measurements and states limits.

## Evidence on Hand

- Measured Phase 1 results: `docs/STAGE1D_RESULTS.md`, `docs/STAGE1E_MEMORY.md`,
  `docs/STAGE1F_RESULTS.md`, with experiment outputs under `outputs/`.
- Architecture and contract: `docs/PHASE2_ARCHITECTURE.md`, `docs/PHASE2_API_CONTRACT.md`
  (v0.4, DRAFT), `docs/PHASE2_STATUS.md`, `docs/PROJECT_HANDOVER.md`.
- Frontend state of play: `services/web/README.md`; seeded preview data in
  `services/web/src/preview/`; MSW fixtures in `services/web/test/msw/`.
- **Absences future work must not fabricate:** no customers, testimonials, press, pricing,
  deployment or production-readiness claims; no real transaction, liquidity or congestion
  data (all data is synthetic and ends 2025-09-30); no independent out-of-time holdout; the
  Stage 1E knowledge base is not yet populated with real cited facts.

## Product Principles

1. **Report, never claim.** Every number on screen is traceable to a measured run, and its
   limits are visible next to it.
2. **Provenance is part of the UI, not a disclaimer.** Simulated, preview, placeholder and
   experimental states are designed, not bolted on.
3. **The split is the subject.** Allocation across venues under capacity is what the
   interface exists to show.
4. **Precision over persuasion.** The primary user is an operator reading data, so density,
   exactness and scanability outrank expression.
5. **Show no field the contract does not define.** Absent data stays absent rather than
   being approximated.

## Accessibility & Inclusion

WCAG 2.2 AA is the target. AA contrast, visible focus, full keyboard operation and
reduced-motion behaviour are requirements for all new work, including the 3D globe surfaces
(which must remain non-essential to understanding any data).
