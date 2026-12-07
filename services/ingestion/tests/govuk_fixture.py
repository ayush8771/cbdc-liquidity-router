"""A **synthetic** GOV.UK bank-holidays document, and a fake transport for it.

Hand-written, in the shape **Z-6 measured**, and deliberately **not the
provider's data**: Gate 3's L-C4 forbids redistribution and the raw response is
held outside Git, so no fixture here reproduces it. The offline check against
the real stored evidence is `infra/govuk_fetch/verify_adapter_offline.py`, which
reads it from local secure storage and is not part of this suite.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Optional

SIMULATION_KIND = "in_process_simulation"
DIVISIONS = ("england-and-wales", "scotland", "northern-ireland")


def event(day: str, title: str = "A Holiday", notes: str = "", bunting: bool = True) -> dict:
    return {"title": title, "date": day, "notes": notes, "bunting": bunting}


def document(years=(2026, 2027), divisions=DIVISIONS) -> dict:
    """One valid document: two events a year per division, distinct dates."""
    return {division: {"division": division,
                       "events": [event(f"{year}-01-0{1 + index}")
                                  for year in years for index in range(2)]}
            for division in divisions}


def body(years=(2026, 2027), divisions=DIVISIONS) -> bytes:
    return json.dumps(document(years, divisions)).encode("utf-8")


@dataclass
class FakeResponse:
    body: bytes = field(default_factory=body)
    status: int = 200
    content_type: str = "application/json; charset=utf-8"
    truncated: bool = False
    etag: Optional[str] = 'W/"0123456789abcdef0123456789abcdef"'


@dataclass
class FakeGovUk:
    """In-process, and it never touches a socket."""

    steps: list = field(default_factory=lambda: [lambda path: FakeResponse()])
    kind: str = SIMULATION_KIND
    calls: list = field(default_factory=list)

    def fetch(self, *, path: str):
        self.calls.append(path)
        step = self.steps[min(len(self.calls) - 1, len(self.steps) - 1)]
        result = step(path)
        if isinstance(result, Exception):
            raise result
        return result
