"""Environment settings for the ingestion component.

Read from the process environment only. **No `.env` file is loaded**, no secret
or credential exists, and nothing here can name an external host: there is no
provider URL setting, because the component contacts nothing (AD-1 §1, D-24).

| Variable | Default | Meaning |
|---|---|---|
| `CBDC_INGESTION_SEED` | `20261125` | The generator seed; it fixes every payload and hash |
| `CBDC_INGESTION_CASE_ID` | `normal` | `synthetic.case_id` on every envelope (AD-4 §3.2) |
| `CBDC_INGESTION_HOST` | `127.0.0.1` | Bind address. The container form sets `0.0.0.0` on its internal network only |
| `CBDC_INGESTION_PORT` | `8300` | Bind port. Never published to the host (AD-1 §3.6) |
| `CBDC_INGESTION_LOG_LEVEL` | `INFO` | Root log level for the process |
| `CBDC_INGESTION_SOURCES` | *(empty)* | Phase 3.3-A: registry `source_id`s to run on the **adapter** path. **Empty by default, which selects nothing** |
| `CBDC_INGESTION_REGISTRY_PATH` | *(packaged)* | Override for `cbdc_ingestion/registry/sources.json`, for tests |
| `CBDC_INGESTION_ALLOCATIONS_PATH` | *(packaged)* | Override for `cbdc_ingestion/registry/seed_allocations.json`, for tests |
| `CBDC_INGESTION_SPOOL_DIR` | *(empty)* | Phase 3.4-S3: the durable handoff spool's directory. **Empty by default, which disables the spool and `GET /v2/events` entirely** (AD-3 H-1). A plain path, never a credential |
| `GOVUK_BANK_HOLIDAYS_ADAPTER` | *(unset)* | Phase 3.6-L-partial S1: enables the Gate 3-approved `govuk.bank_holidays` real source. **Absent and off by default**, and `off`, `0`, `false` and `no` are off. It gates **only** that source: `ECB_FX_ADAPTER` never turns it on and this never turns the ECB source on. With it off the record is inert and no egress exists. It must be on **and** `CBDC_INGESTION_SOURCES` must name the source: either alone starts nothing. **No request has been made to `www.gov.uk`**, and the first real fetch needs its own named permission |
| `ECB_FX_ADAPTER` | *(unset)* | Phase 3.3-L: enables the Gate 3-approved `ecb.fx.reference` real source. **Absent and off by default**, and `off`, `0`, `false` and `no` are off. With it off the record is inert and no egress exists. It must be on **and** `CBDC_INGESTION_SOURCES` must name the source: either alone starts nothing |
| `CBDC_INGESTION_LOAD_MODE` | `off` | Phase 3.7-S (S2), owner decision **Q-2**: a synthetic load mode. `off` is the approved D-24 rate of **2 events/s** and is the default; `sustained` is AD-8 §6.2's **20 events/s** and `peak_a` its **100 events/s** burst rate. Nothing else is accepted — **`peak_b` (200/s) is NOT authorized** (AD-12 §3.3; AD-3 §10 X-1) |

The prefix matches the Phase 2 services' `CBDC_` convention. An unparsable value
is a startup failure, not a silent default: a component that quietly ran on a
different seed would make its own events irreproducible.

**`CBDC_INGESTION_SOURCES` is empty by default, and that is the D-24
preservation** (authorization §7.2, §6.1). With it empty, no registry record
selects the adapter path, the service runs the env-configured generator exactly
as it does today, and the registry and allocation files are **not read at all**.
The D-24 generator takes its seed from `CBDC_INGESTION_SEED` and is exempt from
the registry and seed-allocation checks; an unscoped refusal would refuse to
start the approved slice.

The two path settings exist so tests can point at a fixture registry without
writing to the packaged one, which is **read-only at runtime** and never written
by the process (AD-12 §3.1).
"""
from __future__ import annotations

import os
from dataclasses import dataclass

# Phase 3.7-S (S2): AD-12 §3.3's load modes, as the owner granted them for
# 3.7-S only — `sustained` and `peak_a`. A mode sets ONE number, the generator's
# per-pair interval; the rate is four pairs divided by it, so 200 ms is 20
# events/s and 40 ms is 100 events/s. `off` is the approved D-24 2 000 ms.
#
# Peak B (200/s for 60 s) is deliberately absent: AD-12 §3.3 records that Peak A
# and Peak B conflict and that neither was chosen, and the owner authorized the
# 20/s sustained and 100/s burst modes only.
#
# A load mode is deterministic, like the default: the seed, the sequence and the
# injected clock still fix every payload and every hash. It changes the SCHEDULE
# and nothing else.
LOAD_MODES = {
    "off": 2000,
    "sustained": 200,
    "peak_a": 40,
}

# How many due sequences one generator call may emit per pair (Phase 3.7-S, S2).
# `off` keeps the D-24 bound of 1, so the default path is unchanged. A load mode
# raises it because `due()` emits at most this many per pair per call, which
# otherwise caps the achievable rate at one event per pair per loop iteration:
# the first peak_a run reached 77 of AD-8 §6.2's 100 events/s for exactly that
# reason. 16 covers a loop period of 16 intervals (640 ms at the burst interval)
# and keeps the work per call bounded, which AD-1 §3.4 requires.
LOAD_CATCHUP = {"off": 1, "sustained": 16, "peak_a": 16}
DEFAULT_LOAD_MODE = "off"

DEFAULT_SEED = 20261125
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8300
MAX_SAFE_SEED = 2 ** 53 - 1


@dataclass(frozen=True)
class Settings:
    seed: int = DEFAULT_SEED
    case_id: str = "normal"
    host: str = DEFAULT_HOST
    port: int = DEFAULT_PORT
    log_level: str = "INFO"
    # Phase 3.3-A. Empty selects nothing, which keeps the D-24 generator the
    # service default (authorization §7.2).
    sources: tuple = ()
    registry_path: str = ""
    allocations_path: str = ""
    # Phase 3.4-S3. Empty disables the durable spool and /v2/events, which is
    # the D-24 default (authorization §3 item 2).
    spool_dir: str = ""
    # Phase 3.7-S (S2). "off" is the D-24 rate; a load mode is never a default.
    load_mode: str = DEFAULT_LOAD_MODE
    # Phase 3.3-L. False keeps the real ECB record inert (authorization §1).
    ecb_fx_adapter: bool = False
    # Phase 3.6-L-partial S1. False keeps the real GOV.UK record inert, and it
    # gates that source ONLY (L-G7, decision A-4).
    govuk_bank_holidays_adapter: bool = False

    @property
    def uses_spool(self) -> bool:
        """Whether the durable handoff spool is configured. False by default."""
        return bool(self.spool_dir)

    @property
    def pair_interval_ms(self) -> int:
        """The generator's per-pair interval for this mode. 2 000 ms by default."""
        return LOAD_MODES[self.load_mode]

    @property
    def max_catchup(self) -> int:
        """Due sequences one generator call may emit per pair. 1 by default."""
        return LOAD_CATCHUP[self.load_mode]

    @property
    def events_per_second(self) -> float:
        """The mode's total event rate, for the run's own report (AD-12 §3.3)."""
        return 4000.0 / self.pair_interval_ms

    @property
    def uses_load_mode(self) -> bool:
        """Whether a load mode is selected. False by default."""
        return self.load_mode != DEFAULT_LOAD_MODE

    @property
    def uses_adapter_path(self) -> bool:
        """Whether any registry record was selected. False by default."""
        return bool(self.sources)


def _flag(env, name: str) -> bool:
    """An opt-in flag: absent is off, and an off word is off (3.3-L §1)."""
    return (env.get(name) or "").strip().lower() not in ("", "0", "off", "false", "no")


def _int_env(env, name: str, default: int) -> int:
    raw = env.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer, got {raw!r}") from exc


def from_environment(env=None) -> Settings:
    """The settings in `env`, defaulting to the process environment."""
    env = os.environ if env is None else env
    seed = _int_env(env, "CBDC_INGESTION_SEED", DEFAULT_SEED)
    port = _int_env(env, "CBDC_INGESTION_PORT", DEFAULT_PORT)
    if not 0 <= seed <= MAX_SAFE_SEED:
        raise ValueError("CBDC_INGESTION_SEED must be in [0, 2^53 - 1] (AD-4 §3.2)")
    if not 0 <= port <= 65535:
        raise ValueError("CBDC_INGESTION_PORT must be a TCP port")
    case_id = (env.get("CBDC_INGESTION_CASE_ID") or "normal").strip() or "normal"
    if len(case_id) > 200:
        raise ValueError("CBDC_INGESTION_CASE_ID must be at most 200 characters (AD-4 §3.2)")
    raw_sources = (env.get("CBDC_INGESTION_SOURCES") or "").strip()
    sources = tuple(s.strip() for s in raw_sources.split(",") if s.strip())
    if len(set(sources)) != len(sources):
        raise ValueError("CBDC_INGESTION_SOURCES must not name a source_id twice")
    load_mode = (env.get("CBDC_INGESTION_LOAD_MODE") or DEFAULT_LOAD_MODE).strip().lower() or DEFAULT_LOAD_MODE
    if load_mode not in LOAD_MODES:
        # Named explicitly, including peak_b, so an unauthorized mode fails at
        # start-up rather than silently running at the D-24 rate.
        raise ValueError(
            "CBDC_INGESTION_LOAD_MODE must be one of " + ", ".join(sorted(LOAD_MODES)) +
            " (peak_b, 200 events/s, is not authorized: AD-12 §3.3, AD-3 §10 X-1)"
        )
    return Settings(
        seed=seed,
        case_id=case_id,
        host=(env.get("CBDC_INGESTION_HOST") or DEFAULT_HOST).strip() or DEFAULT_HOST,
        port=port,
        log_level=(env.get("CBDC_INGESTION_LOG_LEVEL") or "INFO").strip().upper() or "INFO",
        sources=sources,
        registry_path=(env.get("CBDC_INGESTION_REGISTRY_PATH") or "").strip(),
        allocations_path=(env.get("CBDC_INGESTION_ALLOCATIONS_PATH") or "").strip(),
        spool_dir=(env.get("CBDC_INGESTION_SPOOL_DIR") or "").strip(),
        load_mode=load_mode,
        ecb_fx_adapter=_flag(env, "ECB_FX_ADAPTER"),
        govuk_bank_holidays_adapter=_flag(env, "GOVUK_BANK_HOLIDAYS_ADAPTER"),
    )
