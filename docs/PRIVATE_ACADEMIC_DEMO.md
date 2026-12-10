# Private academic demonstration

The project owner revised the completion scope on 10 December 2026. The deliverable is a private college major-project demonstration using the implementation merged at [`3e84fa4`](https://github.com/ayush8771/cbdc-liquidity-router/commit/3e84fa4efddfd22ffd6c888ddec6b5b7bda43fbb). The demo accepts simulated routing requests and displays synthetic observations on the demonstration computer. It does not move money or connect to a settlement system.

## Decision record

| Decision | Private demonstration disposition |
|---|---|
| Gate 1 | The owner authorizes controlled experimental PPO for this scope, using only the recorded seed42 / entropy000 checkpoint. Its SHA-256 is `3502639c1884e15d54dd115fba370d81234776b884433baf6fa8f60b8e07c48f`. Hash, model load and projected inference passed. **Served PPO is available with the explicit `--ppo` option** after the approved serializer correction and successful preflight. The approval registry in the base stack stays empty. Raw PPO stays disabled, and waterfall remains the default. |
| Gate 2 and Gate 3 | Existing approvals and limitations stand. Gate 3 remains limited to ECB `fx_rate` and GOV.UK `bank_holiday`, with GOV.UK payload display blocked on the dashboard. The demo uses synthetic observations and does not contact providers. |
| Gate 4 | The owner authorizes a disposable **loopback-only private academic demonstration**. The separate decision for any exposure beyond that boundary remains closed. G4-B/C/D retain their scope. G4-E remains open and D-25 remains in force. |
| Review and operational scope | Formal OpenAPI sign-offs/M0, independent architecture approval, D-19, historical D-20, E-8, hosted overlay-matrix completion, and production operations readiness are no longer completion criteria for this private demonstration. Prior evidence and review gaps remain on record. No additional reviewer concurrence or external assessment is claimed. N-8 remains unmet for persistent enforcement, and retention stays dry-run by default and disposable-only. |

The owner’s scope decision does not resolve the earlier missing exact-head Dev D approval, the incomplete manual merge audit, the OIDC-2 receipt replay and binding limitation, or formal B-4/E-2 closure. The demo defaults to loopback Keycloak OIDC with disposable, per-run username/password accounts. Existing private OIDC and TLS evidence remains useful within its tested scope. The split between synthetic and observed data, capped capacity projection, spent evaluation sets and research-only wording remain in force. PPO has no demonstrated superiority over the waterfall.

## Start the demo

Use Python 3.10 or later, Docker Engine 28 or later with Compose v2, and access to the image and package registries on the first build. Run from the checkout root. Use a fresh temporary directory outside the checkout. This PowerShell example starts the baseline demo. Add `--ppo` to opt into served PPO.

```powershell
$demoRoot = Join-Path ([IO.Path]::GetTempPath()) ("cbdc-demo-" + [guid]::NewGuid().ToString("N"))
python infra/scripts/academic_demo.py --root $demoRoot
# For served PPO, use a fresh root and add --ppo.
```

The launcher prints the exact loopback URL, credential-file location and cleanup command. Use the printed `localhost` URL because the OIDC issuer and callback are tied to that origin. Keycloak has no published port and is reached through the web service. It builds the merged services and starts and seeds a fresh database. For an offline PPO demonstration, run the same command with a fresh root and `--verify-ppo`. That mode runs the PPO preflight in an unpublished inference container with read-only checkpoint and registry mounts, then cleans up without starting the web stack.

1. Open the printed `http://localhost:<port>` URL and choose **Continue to sign-in**. Use the **analyst** account (`u-analyst-1`) and its generated password in the printed `demo-accounts.json`. The **viewer** account is `u-viewer-1`, with its own generated password. Keep the file private and exclude passwords from screenshots and terminal output. Reload the dashboard to show cookie-backed session restoration.
2. On **Dashboard**, show the observation panel and its **SIMULATED** labels. Observation updates are separate from transaction routing inputs.
3. Open **New transaction**. Select **GBR → PHL**, **300000 USD**, **2024-06-14**, and **Historical replay**. Route with **Waterfall**. Open **History** and reopen the saved transaction and its explanation.
4. Open **Compare policies**, re-enter the historical request and compare **Liquidity-aware waterfall** and **Cheapest feasible** on the same state. Open the saved comparison through its permalink. With `--ppo`, select **PPO (projected)** to route as an analyst, then include it as the third policy in the comparison. Point out the experimental label. Use `--verify-ppo` for the offline demonstration.
5. Sign out. Use a separate browser profile for the viewer account to show refusal of experimental requests. Sign-out revokes the application session. Keycloak may retain its own sign-in session in the same profile. Run the printed cleanup command after the demo. It removes the demo project and its disposable database volume.

Use the loopback URL on the demonstration computer. Credentials are per-run, the database is disposable, and the observation feed is the repository's synthetic fixture. The OIDC backend ignores development bearer tokens, and the development token file is mounted only where needed for database seed data.

For local development that needs bearer authentication, start a separate fresh run with `--dev-token` (optionally with `--ppo`). That mode prints the token file and a `127.0.0.1` URL.

## Verification

- Live Chromium on the default Keycloak launcher with `--ppo` verified analyst and viewer username/password login, analyst cookie-session restoration on reload, all three routing policies, saved same-state comparison and checkpoint provenance, viewer PPO refusal, and application logout for both roles. Both sessions returned 401 after logout and reload. A seeded development bearer token also returned 401, the backend had no development-token mount, and only the web service published a loopback port.

- The merged implementation has [35 successful GitHub jobs](https://github.com/ayush8771/cbdc-liquidity-router/commit/3e84fa4efddfd22ffd6c888ddec6b5b7bda43fbb/checks), including [complete hardening](https://github.com/ayush8771/cbdc-liquidity-router/actions/runs/48387557651). The demo reuses this evidence and the earlier [merge audit](reviews/PR50_REVIEW_FOLLOW_UP.md).
- The targeted Chromium walkthrough on the disposable demo confirmed sign-in, synthetic observation updates, waterfall routing, a saved transaction and explanation, same-state comparison, saved comparison reload, and sign-out. It also checked anonymous 401, viewer PPO 403, and analyst PPO disabled 409. The shipped API smoke passed 21/21.
- The [owner-approved T-7 patch](reviews/ACADEMIC_PPO_T7_DISPOSITION.md) corrected the checkpoint object in the shared route and comparison serializer while preserving both schema pins. Live Chromium verified the analyst PPO route and explanation, stored checkpoint provenance, all three policies compared on the same state, and saved comparison reload. It also verified the experimental label, waterfall default, viewer refusal (403), and raw PPO rejection (422). The focused safeguard suite passed 66 tests and conformance passed 89 fixtures and both schemas.
