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

* `country` is **`GBR`** for all three divisions -- ISO 3166-1 alpha-3, which
  the intake requires, has no code for *England and Wales*, *Scotland* or
  *Northern Ireland*;
* `subdivision` is the division as **ISO 3166-2** (`GB-EAW`, `GB-SCT`,
  `GB-NIR`), added under the owner's approval of **B1-A** on 7 December 2026. It
  is **optional in the contract**, so every payload written before it stays
  valid and its subject is unchanged; present, the subject becomes
  `bank_holiday.GBR.GB-SCT` and a reviewer can see the jurisdiction;
* `date` is the holiday's own date, verbatim as published;
* `name` is the holiday's title, **verbatim, including U+2019**, under the
  owner's approval of **B1-B option (ii)** on 7 December 2026: the P-9
  canonicalizer is now RFC 8785 over full Unicode and the intake accepts the
  same subset, so the provider's own text is hashed and stored as written.
  **Nothing is transliterated, normalized or rewritten.**

**Two fields are still dropped at this boundary**: `notes` (`""` or
`"Substitute day"`) and `bunting`. The intake's payload has no field for either,
and adding one was not part of B1-A.
"""
from __future__ import annotations

import json
import sys
import uuid
from datetime import datetime, timezone
from typing import Iterable, Sequence

from .adapters.govuk_bank_holidays import EVENT_TYPE, RESOURCE_PATH, SOURCE_ID
from .adapters.registry import load_registry
from .canonical import payload_sha256

COUNTRY = "GBR"
# B1-A: the division as ISO 3166-2. A closed map, not a transformation: a fourth
# division in the provider's document is a provider change to review, and it is
# refused here rather than guessed at.
SUBDIVISIONS = {
    "england-and-wales": "GB-EAW",
    "scotland": "GB-SCT",
    "northern-ireland": "GB-NIR",
}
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
        raise SourceNotApproved(f"no registry record for {SOURCE_ID}")
    return f"{record.endpoint.rstrip('/')}{RESOURCE_PATH}"


def gate3_ref() -> str:
    """The Gate 3 decision reference, as the STRING both envelope contracts require.

    `contracts/events/event-envelope.v1.schema.json` requires a string on a
    `real` envelope, and so does the observation envelope contract the ECB real
    path already uses (`services/backend/src/observations/envelope.ts`). The
    registry record holds `{ref, status}`; `status` is the REGISTRY's own and is
    asserted here rather than copied onto the wire, so an inactive decision is
    refused before an envelope exists.
    """
    record = load_registry().record_for(SOURCE_ID)
    if record is None or (record.gate3_decision_ref or {}).get("status") != "active":
        raise SourceNotApproved(f"the Gate 3 decision for {SOURCE_ID} is not active")
    ref = record.gate3_decision_ref.get("ref")
    if not isinstance(ref, str) or not ref:
        raise SourceNotApproved(f"the Gate 3 decision for {SOURCE_ID} names no ref")
    return ref


# A stable namespace for this source's identities, so a redelivery of the same
# holiday is the SAME event_id and the intake answers 409 rather than storing a
# second copy. The division is part of the name: the same date and title occur
# in more than one division and they are different items.
EVENT_ID_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, f"{SOURCE_ID}#bank_holiday")


class NotAdmissible(ValueError):
    """One observation cannot be made into an envelope. Refused, never coerced."""


def _admissible_text(value: object) -> bool:
    """B1-B (ii): the intake's Unicode subset, which is what RFC 8785 can hash.

    No control character, no non-character, no unpaired surrogate. U+2019 and
    every other printable code point pass, so provider text is never rewritten.
    """
    if not isinstance(value, str) or not 1 <= len(value) <= MAX_NAME_CHARS:
        return False
    for index, ch in enumerate(value):
        point = ord(ch)
        if point < 0x20 or 0x7F <= point <= 0x9F or point in (0xFFFE, 0xFFFF):
            return False
        if 0xD800 <= point <= 0xDBFF:
            following = ord(value[index + 1]) if index + 1 < len(value) else 0
            if not 0xDC00 <= following <= 0xDFFF:
                return False
        elif 0xDC00 <= point <= 0xDFFF:
            preceding = ord(value[index - 1]) if index else 0
            if not 0xD800 <= preceding <= 0xDBFF:
                return False
    return True


def event_id_for(division: str, day: str, title: str) -> str:
    return str(uuid.uuid5(EVENT_ID_NAMESPACE, f"{division}|{day}|{title}"))


class SourceNotApproved(RuntimeError):
    """The registry or its Gate 3 decision is wrong. A WHOLE-RUN failure.

    Review finding 11, 7 December 2026: this used to be a `NotAdmissible`, so
    `envelopes_for` caught it per item and a missing or withdrawn Gate 3
    decision came out as 253 identical per-item refusals and exit 0. It is a
    condition of the source, not of an observation, so it is now its own type
    and `envelopes_for` does not catch it.
    """


def resolve_source() -> tuple[str, str]:
    """The source URL and Gate 3 reference, read ONCE for a whole run.

    Review finding 11: `envelope_for` called `source_url()` and `gate3_ref()`
    per observation, so one 253-item document loaded and re-validated the
    registry 506 times.
    """
    return source_url(), gate3_ref()


def envelope_for(observation, resolved: tuple[str, str] | None = None) -> dict:
    """One intake envelope from one adapter observation. Raises if inadmissible.

    `resolved` is `resolve_source()`'s pair; omitted, it is read here, which
    keeps every existing caller working.
    """
    url, gate3 = resolve_source() if resolved is None else resolved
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
    subdivision = SUBDIVISIONS.get(division)
    if subdivision is None:
        raise NotAdmissible(f"division {division!r} has no approved ISO 3166-2 code")
    if not _admissible_text(title):
        # The provider's own text, kept as the provider wrote it. A control
        # character or an unpaired surrogate cannot be hashed at all, so it is
        # refused; nothing here rewrites a title to make it fit.
        raise NotAdmissible("payload.name: the title carries a control character, "
                            "a non-character or an unpaired surrogate, or is too long")
    if not isinstance(day, str) or len(day) != 10:
        raise NotAdmissible("payload.date: YYYY-MM-DD")

    moment = datetime.fromtimestamp(
        observation.source_timestamp_ms / 1000, tz=timezone.utc,
    ).strftime("%Y-%m-%dT%H:%M:%S.") + f"{observation.source_timestamp_ms % 1000:03d}Z"
    # Exactly the three keys the intake accepts, in the intake's own shape.
    payload = {"country": COUNTRY, "subdivision": subdivision, "date": day, "name": title}
    return {
        "schema_version": SCHEMA_VERSION,
        "event_id": event_id_for(division, day, title),
        "event_type": EVENT_TYPE,
        "usage": "display_only",
        "source": {"source_id": SOURCE_ID, "transport": "scheduled",
                   "source_url": url, "gate3_decision_ref": gate3},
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
    # Read once, and let a source-level failure propagate: a withdrawn Gate 3
    # decision is not 253 item refusals (review finding 11).
    resolved = resolve_source()
    envelopes: list = []
    refusals: list = []
    for observation in observations:
        try:
            envelopes.append(envelope_for(observation, resolved))
        except (NotAdmissible, KeyError, TypeError) as problem:
            envelopes_key = getattr(observation, "payload", {})
            refusals.append(f"{envelopes_key.get('division', '?')} "
                            f"{envelopes_key.get('date', '?')}: {problem}")
    return tuple(envelopes), tuple(refusals)


# Review finding 10, 7 December 2026: `type=int` accepted any integer, so a
# typo or a stray millisecond/second mix-up produced an envelope whose four
# timestamps all named an instant in 1970 or in the year 50000 -- and because
# all four are the same instant, AD-4 §5's ordering check could not catch it.
# `retrieved` means the instant of OUR fetch, so it must be recent and past.
MIN_RETRIEVED_MS = 1767225600000   # 2026-01-01T00:00:00Z: before this source existed
MAX_RETRIEVED_SKEW_MS = 86_400_000  # a day, which covers a slow hand-run and clock skew


def _retrieved_at_ms(text: str) -> int:
    import argparse

    try:
        value = int(text)
    except ValueError:
        raise argparse.ArgumentTypeError("not an integer number of milliseconds") from None
    now = int(datetime.now(timezone.utc).timestamp() * 1000)
    if not MIN_RETRIEVED_MS <= value <= now + MAX_RETRIEVED_SKEW_MS:
        raise argparse.ArgumentTypeError(
            f"{value} is outside [{MIN_RETRIEVED_MS}, now+{MAX_RETRIEVED_SKEW_MS}]: "
            "`retrieved` is the instant of our own fetch, not an arbitrary time")
    return value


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
    parser.add_argument("--retrieved-at-ms", type=_retrieved_at_ms, required=True,
                        help="the instant the document was fetched (the `retrieved` basis), "
                             "within a day of now and not before 2026-01-01")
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
        print(f"REFUSED {refusal}", file=sys.stderr)
    print(f"INFO {len(envelopes)} admissible, {len(refusals)} refused",
          file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
