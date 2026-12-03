"""The bounded, durable handoff spool (AD-3 H-1, decided 3 December 2026).

Authorized by `docs/PHASE3_34S3_AUTHORIZATION.md` §3 item 1, on the narrow
AD-1 §3.6 [P-6] amendment: **exactly one** writable path, and nothing else in
that component's isolation changes. The spool holds **no credential**, opens
**no socket** and knows nothing about PostgreSQL or Phase 2 — it is a local
file area, not a database.

What it is for: AD-2 **R-7**'s handoff before acceptance. An ingestion crash or
restart must not lose an entry the backend has not yet acknowledged, which is
the unquantifiable loss AD-2 §7 **L-3** records for an in-memory buffer.

Layout, one directory:

- `spool.jsonl` — append-only, one JSON object per line:
  `{"position": <int>, "at_ms": <int>, "event_id": <str>, "envelope": {...}}`.
  Positions are strictly increasing and opaque to the reader.
- `ack` — the highest acknowledged position, written durably before any entry
  is discarded.

**Crash safety.** Every append is `write` + `flush` + `fsync`, so a record that
a reader can see is on disk. A crash in the middle of an append can leave a
**torn trailing line**; `load` discards it and keeps every complete record
before it. A torn record is never half-served, and the position it would have
taken is simply reused.

**Bounds** (AD-2 R-7), the first reached applies: count **12,000**, bytes
**32 MiB**, entry age **10 min**. Reaching one discards the **oldest** entries
and **counts** them (`discarded_exhausted`, `discarded_expired`) — AD-2 §7
**L-1**/**L-2** require the loss to be measured, never silent. Discarding stops
at the acknowledged frontier only for acknowledgement: a bound may discard an
unacknowledged entry, and that is the counted loss the bound exists to bound.

**Acknowledgement** (AD-3 **H-5**): the backend acknowledges a position only
after the entries up to it are committed in P-2. Only then are they discarded.
Everything above the acknowledged position stays, so a backend crash
redelivers rather than loses, and `event_id` identity (H-2(a)) makes the
redelivery harmless.

**No exactly-once claim.** Delivery is at-least-once with an idempotent effect.
"""
from __future__ import annotations

import json
import logging
import os
import threading
from dataclasses import dataclass
from typing import List, Optional

from .clock import Clock, SystemClock

logger = logging.getLogger(__name__)

SPOOL_FILE = "spool.jsonl"
ACK_FILE = "ack"

# AD-2 R-7's three independent limits, the first reached applies.
MAX_ENTRIES = 12_000
MAX_BYTES = 32 * 1024 * 1024
MAX_AGE_MS = 10 * 60 * 1000

COUNTER_NAMES = (
    "appended",
    "served",
    "acknowledged",
    "discarded_acknowledged",
    "discarded_exhausted",
    "discarded_expired",
    "torn_records",
)


@dataclass(frozen=True)
class SpoolEntry:
    """One durable entry. `position` is opaque and strictly increasing."""

    position: int
    at_ms: int
    event_id: str
    envelope: dict


class HandoffSpool:
    """The durable spool over one directory. Thread-safe.

    The generator thread appends; HTTP threads read and acknowledge. One lock
    covers both, because the file and the in-memory index must not disagree.
    """

    def __init__(self, directory: str, *, clock: Optional[Clock] = None,
                 max_entries: int = MAX_ENTRIES, max_bytes: int = MAX_BYTES,
                 max_age_ms: int = MAX_AGE_MS) -> None:
        self.directory = directory
        self.clock: Clock = clock or SystemClock()
        self.max_entries = int(max_entries)
        self.max_bytes = int(max_bytes)
        self.max_age_ms = int(max_age_ms)
        self._lock = threading.Lock()
        self._entries: List[SpoolEntry] = []
        self._bytes = 0
        self._next_position = 1
        self._acknowledged = 0
        self._counters = {name: 0 for name in COUNTER_NAMES}
        os.makedirs(self.directory, exist_ok=True)
        self._load()

    # --------------------------------------------------------------- durability
    @property
    def _path(self) -> str:
        return os.path.join(self.directory, SPOOL_FILE)

    @property
    def _ack_path(self) -> str:
        return os.path.join(self.directory, ACK_FILE)

    def _load(self) -> None:
        """Reads the directory back. A torn trailing record is discarded."""
        self._acknowledged = self._read_ack()
        if not os.path.exists(self._path):
            return
        torn = 0
        with open(self._path, "r", encoding="utf-8") as handle:
            raw_lines = handle.read().split("\n")
        # A complete record always ends in "\n", so the final element is "" on a
        # clean file and a partial record after a crash mid-append.
        trailing = raw_lines.pop()
        if trailing != "":
            torn = 1
        for line in raw_lines:
            if not line:
                continue
            try:
                record = json.loads(line)
                entry = SpoolEntry(
                    position=int(record["position"]), at_ms=int(record["at_ms"]),
                    event_id=str(record["event_id"]), envelope=record["envelope"],
                )
            except (ValueError, KeyError, TypeError):
                # A record that cannot be read is a torn or corrupt one. It is
                # counted and skipped; it is never half-served.
                torn += 1
                continue
            if entry.position <= self._acknowledged:
                continue
            self._entries.append(entry)
            self._bytes += len(line.encode("utf-8")) + 1
            self._next_position = max(self._next_position, entry.position + 1)
        self._counters["torn_records"] = torn
        if torn:
            logger.warning("spool: discarded %d torn record(s) on load", torn)
        # Rewrite without the acknowledged prefix and without the torn tail, so
        # the file on disk is exactly what is being served.
        self._rewrite()

    def _rewrite(self) -> None:
        """Atomically replaces the spool file with the entries held now."""
        tmp = self._path + ".tmp"
        with open(tmp, "w", encoding="utf-8", newline="\n") as handle:
            for entry in self._entries:
                handle.write(self._line(entry))
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, self._path)
        self._bytes = sum(len(self._line(e).encode("utf-8")) for e in self._entries)

    @staticmethod
    def _line(entry: SpoolEntry) -> str:
        return json.dumps(
            {"position": entry.position, "at_ms": entry.at_ms,
             "event_id": entry.event_id, "envelope": entry.envelope},
            separators=(",", ":"), ensure_ascii=False,
        ) + "\n"

    def _read_ack(self) -> int:
        try:
            with open(self._ack_path, "r", encoding="utf-8") as handle:
                return int(handle.read().strip() or 0)
        except (OSError, ValueError):
            return 0

    def _write_ack(self, position: int) -> None:
        tmp = self._ack_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as handle:
            handle.write(str(int(position)))
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, self._ack_path)

    # ------------------------------------------------------------------ writing
    def append(self, envelope: dict) -> int:
        """Spools one validated envelope durably. Returns its position.

        The envelope is stored as it was validated: events are immutable
        (AD-4 §2) and nothing here rewrites one.
        """
        event_id = envelope.get("event_id")
        if not isinstance(event_id, str):
            raise ValueError("a spooled envelope must carry a string event_id (AD-4 §2)")
        with self._lock:
            entry = SpoolEntry(position=self._next_position, at_ms=self.clock.now_ms(),
                               event_id=event_id, envelope=envelope)
            line = self._line(entry)
            with open(self._path, "a", encoding="utf-8", newline="\n") as handle:
                handle.write(line)
                handle.flush()
                os.fsync(handle.fileno())
            self._next_position += 1
            self._entries.append(entry)
            self._bytes += len(line.encode("utf-8"))
            self._counters["appended"] += 1
            self._enforce_bounds()
            return entry.position

    def _enforce_bounds(self) -> None:
        """Discards the oldest while any bound is exceeded. Caller holds the lock."""
        discarded_age = 0
        now_ms = self.clock.now_ms()
        while self._entries and now_ms - self._entries[0].at_ms > self.max_age_ms:
            self._entries.pop(0)
            discarded_age += 1
        discarded_bound = 0
        while self._entries and (len(self._entries) > self.max_entries or self._bytes > self.max_bytes):
            dropped = self._entries.pop(0)
            self._bytes -= len(self._line(dropped).encode("utf-8"))
            discarded_bound += 1
        if discarded_age or discarded_bound:
            self._counters["discarded_expired"] += discarded_age
            self._counters["discarded_exhausted"] += discarded_bound
            self._rewrite()
            logger.warning("spool: discarded oldest entries: expired=%d exhausted=%d",
                           discarded_age, discarded_bound)

    def sweep(self) -> int:
        """Applies the age bound now, without an append. Returns how many expired."""
        with self._lock:
            before = self._counters["discarded_expired"]
            self._enforce_bounds()
            return self._counters["discarded_expired"] - before

    # ------------------------------------------------------------------ reading
    def page(self, after: int = 0, limit: int = 100) -> List[SpoolEntry]:
        """Entries with `position > after`, in position order, at most `limit`."""
        if limit <= 0:
            return []
        with self._lock:
            rows = [e for e in self._entries if e.position > after][:limit]
            self._counters["served"] += len(rows)
            return rows

    def acknowledge(self, position: int) -> int:
        """Acknowledges every entry at or below `position`. Returns how many went.

        The acknowledgement is written durably **before** the entries are
        discarded, so a crash in between leaves entries that are already
        acknowledged — a redelivery that cannot happen, never a loss.
        """
        position = int(position)
        with self._lock:
            if position <= self._acknowledged:
                return 0
            self._acknowledged = position
            self._write_ack(position)
            keep = [e for e in self._entries if e.position > position]
            discarded = len(self._entries) - len(keep)
            self._entries = keep
            self._rewrite()
            self._counters["acknowledged"] += 1
            self._counters["discarded_acknowledged"] += discarded
            return discarded

    # -------------------------------------------------------------- diagnostics
    @property
    def acknowledged(self) -> int:
        with self._lock:
            return self._acknowledged

    @property
    def next_position(self) -> int:
        """The position the next append will take."""
        with self._lock:
            return self._next_position

    def __len__(self) -> int:
        with self._lock:
            return len(self._entries)

    def counters(self) -> dict:
        """AD-2 R-17's spool counters: occupancy, expiries and exhaustion losses."""
        with self._lock:
            return {
                **self._counters,
                "occupancy": len(self._entries),
                "occupancy_bytes": self._bytes,
                "acknowledged_position": self._acknowledged,
                "next_position": self._next_position,
            }
