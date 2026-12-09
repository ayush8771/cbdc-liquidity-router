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

**Bounds, and backpressure instead of discard** (AD-2 R-7; owner decision of
3 December 2026). The limits are count **12,000** and bytes **32 MiB**. When one
is reached the spool **refuses the new append** — `append` raises `SpoolFull` and
counts `rejected_full` — and **nothing already spooled is discarded**. An entry
that is durably spooled is therefore lost only by acknowledgement, never by a
bound.

The **loss contract this leaves**, stated for the owner rather than hidden: a
refused append means the event **was never handed off**, so it is counted at the
producer (`rejected_full` here, `handoff_rejected` on the service) and is lost
**before** the acceptance point exactly as AD-2 §7 **L-4** describes
pre-acceptance loss. That is unavoidable without an unbounded spool: the only
other choices are to discard something already accepted for handoff (which this
decision rejects) or to block the generator (which would stall the component).
The **age limit no longer discards**: entry age is reported
(`oldest_age_ms`, `stale_unacknowledged`) so a stalled consumer is visible, and
the count and byte limits are what bound the storage.

**Compaction.** Discarding an acknowledged prefix does not rewrite the file
every time: the acknowledgement itself is durable first, and `load` skips every
position at or below it, so the prefix left behind is dead weight and never
served. The file is compacted once the dead bytes exceed both
`COMPACT_MIN_BYTES` and the kept window, which bounds it at about twice the kept
window and keeps the cost off the producer's lock. The **count and byte bounds
apply to the kept window**, which is what a crash would have to redeliver.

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

# AD-2 R-7's storage limits. Reaching either refuses the append; neither
# discards. `STALE_AFTER_MS` only reports an unacknowledged backlog's age.
MAX_ENTRIES = 12_000
MAX_BYTES = 32 * 1024 * 1024
STALE_AFTER_MS = 10 * 60 * 1000

# How many acknowledged bytes may sit in the file before it is compacted, when
# that is more than the kept window itself. Compaction rewrites the whole file
# under the lock the producer needs for every append, so doing it on every
# acknowledgement costs O(backlog) per pass: measured at 170 ms with a
# 3 200-entry backlog, which stalled the generator and pushed AD-8 S3.1's
# T1-to-T6 p95 past its budget under the S6.2 burst. Amortizing it keeps the
# file within about twice the kept window plus this much.
COMPACT_MIN_BYTES = 1024 * 1024

COUNTER_NAMES = (
    "appended",
    "served",
    "acknowledged",
    "discarded_acknowledged",
    # Appends refused because a bound was reached. Pre-acceptance loss, counted
    # exactly (AD-2 §7 L-4); nothing already spooled is discarded for a bound.
    "rejected_full",
    "torn_records",
    # Positions missing from the kept window: a durability defect, counted and
    # reported rather than served as if the sequence were whole.
    "position_gaps",
)


class SpoolFull(Exception):
    """A bound was reached, so the append is refused. The spool is unchanged."""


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
                 stale_after_ms: int = STALE_AFTER_MS) -> None:
        self.directory = directory
        self.clock: Clock = clock or SystemClock()
        self.max_entries = int(max_entries)
        self.max_bytes = int(max_bytes)
        self.stale_after_ms = int(stale_after_ms)
        self._lock = threading.Lock()
        self._entries: List[SpoolEntry] = []
        self._bytes = 0
        # Acknowledged bytes still in the file, awaiting compaction.
        self._stale_bytes = 0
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
        gaps = 0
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
            if self._entries and entry.position != self._entries[-1].position + 1:
                # A hole in the kept window: positions are assigned +1 per
                # append, so a missing one means a record was lost or rewritten.
                gaps += entry.position - self._entries[-1].position - 1
            self._entries.append(entry)
            self._bytes += len(line.encode("utf-8")) + 1
            self._next_position = max(self._next_position, entry.position + 1)
        self._counters["torn_records"] = torn
        self._counters["position_gaps"] = gaps
        if gaps:
            logger.error("spool: %d position(s) missing from the kept window", gaps)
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
        self._stale_bytes = 0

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
        if os.name == "posix":
            directory = os.open(self.directory, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)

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
            # Backpressure, not discard: the bound refuses the NEW event and
            # keeps every entry already spooled (owner decision, §2 above).
            if (len(self._entries) + 1 > self.max_entries
                    or self._bytes + len(line.encode("utf-8")) > self.max_bytes):
                self._counters["rejected_full"] += 1
                logger.warning("spool full: append refused (entries=%d bytes=%d)",
                               len(self._entries), self._bytes)
                raise SpoolFull(
                    f"spool is full: {len(self._entries)} entries, {self._bytes} bytes")
            with open(self._path, "a", encoding="utf-8", newline="\n") as handle:
                handle.write(line)
                handle.flush()
                os.fsync(handle.fileno())
            self._next_position += 1
            self._entries.append(entry)
            self._bytes += len(line.encode("utf-8"))
            self._counters["appended"] += 1
            return entry.position

    @property
    def full(self) -> bool:
        """Whether the next append would be refused."""
        with self._lock:
            return len(self._entries) >= self.max_entries or self._bytes >= self.max_bytes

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
            self._write_ack(position)
            self._acknowledged = position
            keep = [e for e in self._entries if e.position > position]
            discarded = len(self._entries) - len(keep)
            # Positions only increase, so what goes is always the prefix.
            dropped_bytes = sum(len(self._line(e).encode("utf-8"))
                                for e in self._entries[:discarded])
            self._entries = keep
            self._bytes -= dropped_bytes
            self._stale_bytes += dropped_bytes
            # The acknowledgement is already durable, and `_load` skips every
            # position at or below it, so leaving the prefix in the file loses
            # nothing and serves nothing: `page` reads the kept window only.
            if self._stale_bytes >= max(COMPACT_MIN_BYTES, self._bytes):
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
        """AD-2 R-17's spool counters: occupancy, refusals and backlog age."""
        with self._lock:
            now_ms = self.clock.now_ms()
            oldest_age_ms = 0 if not self._entries else now_ms - self._entries[0].at_ms
            return {
                **self._counters,
                "occupancy": len(self._entries),
                "occupancy_bytes": self._bytes,
                "acknowledged_position": self._acknowledged,
                "next_position": self._next_position,
                "oldest_age_ms": oldest_age_ms,
                # A consumer that has not acknowledged within the staleness
                # window: reported, never a reason to discard.
                "stale_unacknowledged": 1 if oldest_age_ms > self.stale_after_ms else 0,
            }
