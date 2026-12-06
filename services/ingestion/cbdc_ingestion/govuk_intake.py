"""S4 -> S3: the GOV.UK observations, as review-intake envelopes (B-1, B-2).

Phase 3.6-L-partial, under the owner's bounded B-1/B-2 authorization of
6 December 2026. It is the **only** connection between the adapter and the
review queue, and it is a **hand-run CLI**: nothing in the service calls it, the
ingestion service refuses every real record outright, and
`REVIEW_REAL_INTAKE`/`REVIEW_OBSERVED` are off by default. It makes **no network
request of any kind** -- neither to the provider (Z-6 and G-TS1 are spent) nor to
the backend: it writes envelopes to stdout and a person submits them.

**The payload contract is PRESERVED, not amended.** The review intake requires a
`bank_holiday` payload of exactly `{country, date, name}`
(`services/backend/src/review/validate.ts`), and that is what this module emits:

* `country` is **`GBR`** for all three divisions. That is correct and
  **deliberately under-determined**: ISO 3166-1 alpha-3, which the intake
  requires, has no code for *England and Wales*, *Scotland* or *Northern
  Ireland* -- those are ISO 3166-**2** subdivisions. So the division CANNOT be
  carried in `country`.
* `date` is the holiday's own date, verbatim as published.
* `name` is the holiday's title, verbatim.

**Three fields are therefore DROPPED at this boundary**: `division`, `notes`
(`""` or `"Substitute day"`) and `bunting`. They are present in the adapter's
observation and are **not** in the envelope. The division survives only as part
of the deterministic `event_id`, which is an identity, not a readable field: a
reviewer sees `GBR` and cannot tell which division an item came from. Carrying
it needs an **amendment to the intake payload contract**, which this work is not
authorized to make; the exact proposed change is in
`docs/PHASE3_36L_PARTIAL_PROGRESS.md` §13.

**A non-ASCII title is REFUSED, never transliterated.** 54 of the 253 real
titles contain U+2019 (`New Year's Day`, `St Andrew's Day`, `St Patrick's Day`,
`Battle of the Boyne (Orangemen's Day)`). Both the intake's printable-ASCII rule
and this package's own P-9 canonicalizer refuse them, so such an item has no
admissible `payload_sha256` at all. Rewriting the provider's text to fit would
be altering real data, so it is refused and counted instead.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Iterable, Sequence

from .adapters.govuk_bank_holidays import EVENT_TYPE, RESOURCE_PATH, SOURCE_ID
from .adapters.registry import load_registry
from .canonical import payload_sha256

COUNTRY = "GBR"
SCHEMA_VERSION = "1.0"
REVIEW_REQUIRED = "REVIEW_REQUIRED"
MAX_NAME_CHARS = 200

# The source URL and the Gate 3 reference come from the REGISTRY RECORD, never
# from a literal here: `registry/sources.json` is configuration under review,
# and `tests/test_boundary.py` forbids a provider URL in this package's code.
# One source of truth, and this module cannot name a host the record does not.
def source_url() -> str:
    record = load_registry().record_for(SOURCE_ID)
    if record is None:
        raise NotAdmissible(f"no registry record for {SOURCE_ID}")
    return f"{record.endpoint.rstrip('/')}{RESOURCE_PATH}"


def gate3_ref() -> dict:
    record = load_registry().record_for(SOURCE_ID)
    if record is None or (record.gate3_decision_ref or {}).get("status") != "active":
        raise NotAdmissible(f"the Gate 3 decision for {SOURCE_ID} is not active")
    return dict(record.gate3_decision_ref)


# A stable namespace for this source's identities, so a redelivery of the same
# holiday is the SAME event_id and the intake answers 409 rather than storing a
# second copy. The division is part of the name: the same date and title occur
# in more than one division and they are different items.
EVENT_ID_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, f"{SOURCE_ID}#bank_holiday")


class NotAdmissible(ValueError):
    """One observation cannot be made into an envelope. Refused, never coerced."""


def _ascii_text(value: object) -> bool:
    return (isinstance(value, str) and 1 <= len(value) <= MAX_NAME_CHARS
            and all(32 <= ord(c) < 127 for c in value))


def event_id_for(division: str, day: str, title: str) -> str:
    return str(uuid.uuid5(EVENT_ID_NAMESPACE, f"{division}|{day}|{title}"))


def envelope_for(observation) -> dict:
    """One intake envelope from one adapter observation. Raises if inadmissible."""
    payload_in = observation.payload
    if observation.event_type != EVENT_TYPE:
        raise NotAdmissible(f"event_type {observation.event_type!r}: only {EVENT_TYPE} is approved")
    if observation.source_timestamp_basis != "retrieved" or observation.source_timestamp_ms is None:
        # The basis is the adapter's, and `retrieved` is what F-2A-1 approved for
        # this source. Anything else would be a different source or a defect.
        raise NotAdmissible("source_timestamp_basis must be 'retrieved' with a timestamp")
    division = str(payload_in["division"])
    day = payload_in["date"]
    title = payload_in["title"]
    if not _ascii_text(title):
        # The provider's own text, kept as the provider wrote it. See the module
        # docstring: altering it is not an option this code takes.
        raise NotAdmissible("payload.name: the title is outside printable ASCII "
                            "(the intake rule and the P-9 canonicalizer both refuse it)")
    if not isinstance(day, str) or len(day) != 10:
        raise NotAdmissible("payload.date: YYYY-MM-DD")

    moment = datetime.fromtimestamp(
        observation.source_timestamp_ms / 1000, tz=timezone.utc,
    ).strftime("%Y-%m-%dT%H:%M:%S.") + f"{observation.source_timestamp_ms % 1000:03d}Z"
    # Exactly the three keys the intake accepts, in the intake's own shape.
    payload = {"country": COUNTRY, "date": day, "name": title}
    return {
        "schema_version": SCHEMA_VERSION,
        "event_id": event_id_for(division, day, title),
        "event_type": EVENT_TYPE,
        "usage": "display_only",
        "source": {"source_id": SOURCE_ID, "transport": "scheduled",
                   "source_url": source_url(), "gate3_decision_ref": gate3_ref()},
        "provenance_class": "real",
        "derived_from": [],
        "derivation": None,
        "timestamps": {
            # `retrieved` is the instant of OUR fetch: the provider publishes
            # none (F-2A-1 option (i)). All four are that instant, so AD-4 §5's
            # retrieved_at <= emitted_at holds by construction.
            "source_timestamp": moment,
            "source_timestamp_basis": "retrieved",
            "retrieved_at": moment,
            "emitted_at": moment,
        },
        "source_sequence": None,
        "payload": payload,
        "payload_sha256": payload_sha256(EVENT_TYPE, payload),
        "raw_sha256": None,
        # Every item arrives withheld: review is the point, and there is no
        # branch here that can produce `validated`.
        "validation": {"status": "quarantined", "reasons": [REVIEW_REQUIRED]},
        # No extraction tool is approved; nothing here scrapes (C-13 unapproved).
        "extraction": None,
        # A review is recorded by an authenticated reviewer, never asserted here.
        "review": None,
        "supersedes": None,
        "synthetic": None,
    }


def envelopes_for(observations: Iterable) -> tuple[Sequence[dict], Sequence[str]]:
    """Every admissible envelope, and one refusal reason per refused item.

    Fail-closed **per item, with a visible count**: an inadmissible observation
    is refused and reported, never silently dropped and never coerced. The
    caller decides what a refusal means; this module never guesses.
    """
    envelopes: list = []
    refusals: list = []
    for observation in observations:
        try:
            envelopes.append(envelope_for(observation))
        except (NotAdmissible, KeyError, TypeError) as problem:
            envelopes_key = getattr(observation, "payload", {})
            refusals.append(f"{envelopes_key.get('division', '?')} "
                            f"{envelopes_key.get('date', '?')}: {problem}")
    return tuple(envelopes), tuple(refusals)


def main(argv: Sequence[str] | None = None) -> int:
    """Reads a bank-holidays document from a file, writes envelopes to stdout.

    **No network.** The document is a file: either a synthetic fixture or an
    evidence file held outside the repository. `--confirm-real-intake` is
    required, so no pipeline, test or script produces real envelopes by accident.
    """
    import argparse

    from .adapters.govuk_bank_holidays import GovUkBankHolidaysAdapter, parse_payload

    parser = argparse.ArgumentParser(
        description="GOV.UK bank holidays -> review-intake envelopes. Offline; no request is made.")
    parser.add_argument("document", help="a file holding the bank-holidays JSON document")
    parser.add_argument("--retrieved-at-ms", type=int, required=True,
                        help="the instant the document was fetched (the `retrieved` basis)")
    parser.add_argument("--confirm-real-intake", action="store_true",
                        help="required: these envelopes are provenance_class real")
    parser.add_argument("--limit", type=int, default=0, help="at most N envelopes (0 = all)")
    args = parser.parse_args(argv)
    if not args.confirm_real_intake:
        print("refusing: --confirm-real-intake is required (these envelopes are real)")
        return 2

    retrieved = datetime.fromtimestamp(args.retrieved_at_ms / 1000, tz=timezone.utc)
    with open(args.document, "rb") as handle:
        body = handle.read()
    parsed = parse_payload(body, today=retrieved.date())
    observations = GovUkBankHolidaysAdapter().normalize(parsed, retrieved)
    envelopes, refusals = envelopes_for(observations)
    if args.limit > 0:
        envelopes = envelopes[: args.limit]
    for envelope in envelopes:
        print(json.dumps(envelope, separators=(",", ":"), sort_keys=True))
    for refusal in refusals:
        print(f"REFUSED {refusal}", file=__import__("sys").stderr)
    print(f"INFO {len(envelopes)} admissible, {len(refusals)} refused",
          file=__import__("sys").stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
