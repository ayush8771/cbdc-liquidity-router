# Proposed T-7 disposition for served academic PPO

**Approved by the project owner on 10 December 2026.** The owner explicitly approved the serializer blob and raw patch SHA-256 below for the private academic demonstration. The patch hash was verified before application and the resulting serializer blob matched the authorization. The proposal targets merged PR #50 at `3e84fa4efddfd22ffd6c888ddec6b5b7bda43fbb`, whose source tree matches PR head `e6f70e0`.

| Identity | Value |
|---|---|
| Protected file | `services/inference/cbdc_inference/api/routers/route.py`, modification only, mode `100644` |
| Current Git blob | `5c5c521aa2cd69a9ca24d2b8e182f9be9f4ac436` |
| Proposed Git blob | `81f7c3db5792079839563aa6a57355262e246ae1` |
| Exact proposal | [ACADEMIC_PPO_T7_PROPOSAL.patch](ACADEMIC_PPO_T7_PROPOSAL.patch) |
| Raw patch SHA-256 | `ff038e3815face025e8ef53c5a0dca8c277d8dc7623d621eb2f111af45a0d515` |

The shared route and comparison serializer currently emits the worker's checkpoint hash as a string. The pinned schema requires a checkpoint object or null. The proposed code keeps null for baseline results, uses the engine's existing verified checkpoint metadata for a checkpoint-bearing result, and returns `NOT_READY` if metadata is absent or its hash differs from the result. The decision ID and its inputs remain unchanged.

The companion safeguard diff adds the exact route blob to the existing content-pin mechanism and exercises the route path in its staged/worktree, mode and negative tests. Existing OpenAPI pins, the historical app pin, the `528878e` baseline, path coverage and protected status checks are preserved. The previous OpenAPI proposal artifact is unchanged. The inherited unrelated staged-edit limitation still applies. No directory or pathname-only exception is proposed.

Before approval, `git apply --check --ignore-space-change docs/reviews/ACADEMIC_PPO_T7_PROPOSAL.patch` passed. Four in-memory controls on the proposed function passed against the pinned schema and synthetic worker metadata. These covered checkpoint object, baseline null, mismatched hash and missing metadata. These pre-approval controls ran before applying the patch. Existing demo evidence establishes checkpoint integrity and offline inference and reproduces the served 502 prior to the correction.

After approval, T-7, T-8 and all 66 focused safeguard tests passed. The disposable loopback run used read-only seed42 / entropy000 mounts. Live Chromium verified analyst routing, three-policy same-state comparison, stored provenance, frontend experimental labeling, viewer refusal, waterfall default and raw PPO refusal. The optional launcher is enabled for this scope.
