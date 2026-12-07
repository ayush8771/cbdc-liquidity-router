#!/usr/bin/env python3
"""One named permission per provider request, and a spent one is refused.

Phase 3.6-L-partial. Z-6 (one GET) and G-TS1 (one HEAD) are **spent**: each was
granted for one request and used. Nothing in the repository stopped either
script from running a second time, so this is the interlock. A re-run is a NEW
request and needs a NEW named permission, which the owner grants by name.

The caller must set `GOVUK_REQUEST_PERMISSION` to that new reference. It is
refused when unset, when blank, or when it names a permission already spent.
The Compose overlay also requires the variable with no default, so an
accidental `up` fails at interpolation before a container exists; this is the
second, independent guard, and the one that survives running a script by hand.
"""
from __future__ import annotations

import os

# Every permission granted for a request to www.gov.uk that has been used.
# Append to this list when a permission is spent; never remove an entry.
SPENT = {
    "Z-6": "one GET, spent 6 December 2026 at 14:51:43 UTC",
    "G-TS1": "one HEAD, spent 6 December 2026 at 15:00:11 UTC",
}

ENV_VAR = "GOVUK_REQUEST_PERMISSION"


def permission_or_refuse() -> str:
    """The named permission for this run, or a refusal printed and SystemExit 2."""
    named = (os.environ.get(ENV_VAR) or "").strip()
    if not named:
        print(f"FAIL {ENV_VAR} is unset: a provider request needs a named permission "
              f"from the owner. Spent: {', '.join(sorted(SPENT))}")
        raise SystemExit(2)
    if named in SPENT:
        print(f"FAIL {ENV_VAR}={named} is SPENT ({SPENT[named]}). A re-run is a new "
              f"request and needs a new named permission")
        raise SystemExit(2)
    print(f"PASS the run names an unspent permission: {named}")
    return named
