"""D-G3-7's fetch counters, on disk, **outside the ingestion package**.

Why here and not in `cbdc_ingestion`: `tests/test_boundary.py` asserts that the
package writes no file anywhere, and the single exemption (`spool.py`, one named
volume) is a narrow owner amendment, AD-1 §3.6 [P-6]. Widening that control is
an approval question, not a refactor. So the ledger is injected the same way the
HTTPS transport is — the adapter takes an object, this module is the
implementation, and it lives outside every build context with the rest of
`infra/ecb_fetch/`.

What it closes: the ceiling counters were process state, so a restart or a crash
loop re-fetched the same publication once per start and handed back the day's
request budget and the retry allowance with it. Written atomically **before**
each request, so a crash during a request still spends it.
"""
from __future__ import annotations

import json
import os
from datetime import date
from pathlib import Path


class LedgerUnreadable(RuntimeError):
    """The ledger exists but cannot be read. A refusal, never a reset.

    Starting from zero because the file is corrupt is exactly the restart
    bypass the ledger exists to close: it would hand back a full day's request
    budget on every failed read.
    """


class CeilingLedger:
    """The adapter's `ledger` seam: `load()` once at construction, `save()` per change.

    shortcut: no file lock, so two processes sharing one ledger each load a
    snapshot and overwrite the other's counters — the bypass, by another route.
    It holds because the one live path, `run_single_fetch.py`, is a single
    container run by hand. Upgrade it to an exclusive lock (failing closed on a
    held lock) before anything runs this on a schedule or more than once at a
    time.
    """

    def __init__(self, path, label: str = "ECB") -> None:
        self.path = Path(path)
        # `label` names the source in a refusal, so one ledger class can serve
        # more than one adapter without a misleading message. It defaults to
        # "ECB", so every existing message is byte-for-byte what it was.
        self.label = label

    def load(self) -> dict:
        """The stored state, or empty on a first run. A bad file refuses."""
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}
        except (OSError, ValueError) as exc:
            raise LedgerUnreadable(
                f"the {self.label} ceiling ledger at {self.path} could not be read "
                f"({exc.__class__.__name__}): refusing rather than restarting the D-G3-7 "
                "counters from zero") from None
        if not isinstance(raw, dict):
            raise LedgerUnreadable(f"the {self.label} ceiling ledger at {self.path} is not a JSON object")
        state = {
            "fetched": set(),
            "request_day": None,
            "requests_today": 0,
            "retries_this_publication": 0,
        }
        for day in raw.get("fetched", []):
            if not isinstance(day, str):
                raise LedgerUnreadable(f"the ledger at {self.path} has a non-string fetched entry")
            try:
                state["fetched"].add(date.fromisoformat(day))
            except ValueError:
                raise LedgerUnreadable(
                    f"the ledger at {self.path} has an unparsable fetched date {day!r}") from None
        stored_day = raw.get("request_day")
        if stored_day is not None:
            if not isinstance(stored_day, str):
                raise LedgerUnreadable(f"the ledger at {self.path} has a non-string request_day")
            try:
                state["request_day"] = date.fromisoformat(stored_day)
            except ValueError:
                raise LedgerUnreadable(
                    f"the ledger at {self.path} has an unparsable request_day "
                    f"{stored_day!r}") from None
        for counter in ("requests_today", "retries_this_publication"):
            value = raw.get(counter, 0)
            # A bool is an int in Python; a float would silently truncate.
            if not isinstance(value, int) or isinstance(value, bool) or value < 0:
                raise LedgerUnreadable(
                    f"the ledger at {self.path} has a non-counter {counter}: {value!r}")
            state[counter] = value
        return state

    def save(self, *, fetched, request_day, requests_today, retries_this_publication) -> None:
        """Writes the counters atomically: a torn file would refuse on the next start."""
        payload = json.dumps({
            "fetched": sorted(day.isoformat() for day in fetched),
            "request_day": None if request_day is None else request_day.isoformat(),
            "requests_today": int(requests_today),
            "retries_this_publication": int(retries_this_publication),
        }, indent=2) + "\n"
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(self.path.name + ".tmp")
        with open(tmp, "w", encoding="utf-8") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, self.path)
