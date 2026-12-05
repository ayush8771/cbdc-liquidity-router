"""A controllable TEST-ONLY fake ECB, for Phase 3.3-L S5 (T-1 to T-6).

**Why a fake and not the provider.** The authorization is explicit: "T-1 to T-6
are exercised against a local fault injector, not the provider — the A-4
pattern. Faults are simulated; the provider is contacted only once the whole set
passes." A transport fault driven from a real network is not reproducible and
would spend the one authorized fetch on an error.

**What a fault here is, and is not.** These are the *adapter-visible*
consequences of each transport fault — a TLS handshake that fails, a name that
does not resolve, a connection reset mid-response — raised at the seam the
adapter actually depends on. They are **not** the wire events themselves: no TLS
library, no resolver and no socket is involved, and the exit record says so
plainly. The live-transport set remains outstanding until something exercises it
on a real connection.

Every fault is raised as an exception **type the adapter cannot distinguish from
the real client's**, because the real client in `infra/ecb_fetch/` raises the
same `ClientFailure` shape. That is what makes this exercise evidence about the
adapter's handling rather than about the fake.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

# The kind the ingestion transport seam admits for an in-process simulation.
# Declared, not guessed: `transport.assert_admissible` refuses anything else.
SIMULATION_KIND = "in_process_simulation"

CLEAN_CSV = (
    'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE\n'
    'EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,{day},{rate}\n'
)


def clean_csv(day: str, rate: str = "1.0734") -> bytes:
    """One publication, in the ECB's SDMX CSV shape. The rate stays a string."""
    return CLEAN_CSV.format(day=day, rate=rate).encode("utf-8")


class ClientFailure(Exception):
    """A transport failure, in the shape the real client raises.

    `reason` is the adapter-visible reason code; `transient` says whether the
    client considers a retry meaningful. The adapter classifies and records it;
    nothing here decides policy.
    """

    def __init__(self, reason: str, *, transient: bool = True) -> None:
        super().__init__(reason)
        self.reason = reason
        self.transient = bool(transient)


@dataclass
class FakeResponse:
    """What a successful fetch yields: a status, a content type and a body."""

    status: int = 200
    content_type: str = "text/csv"
    body: bytes = b""
    # True when the client stopped at its body cap: a PARTIAL response, which
    # AD-5 §7.3 makes a whole-response rejection even if its rows parse.
    truncated: bool = False


# The S5 set, by the name the exit record uses. Each value is the reason code the
# client raises, so a test names the fault rather than a string literal.
ECB_FAULTS = {
    "T-1 tls_handshake": "tls_handshake_failed",
    "T-2 dns": "dns_resolution_failed",
    "T-3 socket_reset": "connection_reset_mid_response",
    "T-4 redirect": "redirect_refused",
    "T-5 egress": "egress_host_not_allowed",
    "T-6 http_error": None,          # delivered as a status, not an exception
}


@dataclass
class FakeEcb:
    """A scripted provider: one step per fetch, then the last step repeats.

    The repeat is deliberate. A script that ran out would make the adapter's
    next cycle fail for a reason the test did not choose, which is how a fault
    test starts proving something else.
    """

    steps: list = field(default_factory=list)
    kind: str = SIMULATION_KIND
    calls: list = field(default_factory=list)
    allowlist: tuple = ("data-api.ecb.europa.eu",)
    host: str = "data-api.ecb.europa.eu"

    def fetch(self, *, path: str, publication: str):
        """One request. Records what was asked for, then performs the step."""
        self.calls.append({"path": path, "publication": publication})
        if not self.steps:
            raise ClientFailure("script_exhausted", transient=False)
        step = self.steps[min(len(self.calls) - 1, len(self.steps) - 1)]
        # The egress allowlist is the client's, not the adapter's: a host off it
        # never reaches a connection. Simulated here in the same position.
        if self.host not in self.allowlist:
            raise ClientFailure("egress_host_not_allowed", transient=False)
        if isinstance(step, ClientFailure):
            raise ClientFailure(step.reason, transient=step.transient)
        if isinstance(step, FakeResponse):
            return step
        if callable(step):
            return step(path=path, publication=publication)
        raise AssertionError(f"unknown script step {step!r}")
