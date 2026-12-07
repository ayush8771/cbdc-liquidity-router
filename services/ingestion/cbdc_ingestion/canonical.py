"""Canonical JSON (RFC 8785 subset) and the AD-4 `payload_sha256`.

AD-4 §2 defines `payload_sha256` as the SHA-256 of the RFC 8785 (JCS) form of
`{"event_type": ..., "payload": ...}`, lowercase hex.

This module implements the canonicalizer approved as P-9 (AD-1 §3.7, Dev A
technical approval, Dev B and Dev D approval), with no new dependency.

**Updated 7 December 2026 under the owner's approval of B1-B option (ii):**
strings are canonicalized over **full Unicode**, not only ASCII, because the
GOV.UK provider's own titles carry U+2019 and rewriting provider text to fit a
validator is not an option this path takes. Two things changed and nothing else:
string escaping follows RFC 8785 section 3.2.2.2 for **every** code point, and
object keys are sorted by **UTF-16 code unit** as RFC 8785 section 3.2.3
requires, rather than by code point. **For printable-ASCII input both are
byte-identical to the previous implementation**, so every hash written before
this change is unchanged -- asserted by `tests/test_payload_hash.py` against the
committed cross-language vectors and, when importable, against `rfc8785`.

It still refuses what it cannot canonicalize byte-identically to a full RFC 8785
implementation, rather than guessing:

- **no numbers and no booleans.** AD-4 §4 requires every payload number to be a
  decimal *string*, precisely so that JSON number formatting (RFC 8785 §3.2.2's
  ECMAScript rules) cannot change a value or a hash. Refusing numbers here keeps
  that guarantee enforced instead of assumed.
- **no unpaired surrogate and no non-character.** A lone surrogate has no UTF-8
  encoding at all, so it cannot be hashed; U+FFFE and U+FFFF are refused with
  it. Everything else -- U+2019, accents, non-BMP code points -- is
  canonicalized.

`null` is permitted, because AD-4 writes absent values out as `null`.

`tests/test_payload_hash.py` checks this implementation against `rfc8785` on
every fixture when that package is importable, and against the committed
cross-language vectors `contracts/test-vectors/event_payload_hash.v1.json`
(AD-1 §3.7) always. The backend validates the same hash independently.
"""
from __future__ import annotations

import hashlib
from typing import Any

# RFC 8785 §3.2.2.2 two-character escapes, plus \u00XX for the other controls.
_ESCAPES = {'"': '\\"', "\\": "\\\\", "\b": "\\b", "\f": "\\f",
            "\n": "\\n", "\r": "\\r", "\t": "\\t"}


class CanonicalizationError(ValueError):
    """The value is outside the subset this canonicalizer guarantees (P-9)."""


def _string(value: str) -> str:
    r"""RFC 8785 3.2.2.2: the two-character escapes, \u00xx for the other C0
    controls, and every other code point literal."""
    out = ['"']
    for ch in value:
        point = ord(ch)
        if ch in _ESCAPES:
            out.append(_ESCAPES[ch])
        elif point < 0x20:
            # Lowercase hex, as RFC 8785 3.2.2.2 specifies.
            out.append("\\u%04x" % point)
        elif 0xD800 <= point <= 0xDFFF:
            raise CanonicalizationError(
                "an unpaired surrogate has no UTF-8 encoding and cannot be canonicalized")
        elif point in (0xFFFE, 0xFFFF):
            raise CanonicalizationError("U+FFFE and U+FFFF are not canonicalized here")
        else:
            out.append(ch)
    out.append('"')
    return "".join(out)


def _key_order(key: str) -> bytes:
    """RFC 8785 3.2.3 sorts object keys by UTF-16 code unit, not code point.

    The two orders differ only where a non-BMP code point meets one in
    U+E000..U+FFFF, so for ASCII keys this is the order Python's own `sorted`
    gave before -- which is why no existing hash moves.
    """
    try:
        return key.encode("utf-16-be")
    except UnicodeEncodeError:
        # A lone surrogate in a KEY: refused here, as it is in a value. Without
        # this the sort raised UnicodeEncodeError instead of the subset error.
        raise CanonicalizationError(
            "an unpaired surrogate has no UTF-8 encoding and cannot be canonicalized") from None


def canonicalize(value: Any) -> str:
    """The RFC 8785 serialisation of `value`, within the P-9 subset.

    Object keys are sorted ascending; there is no whitespace. A value outside the
    subset raises `CanonicalizationError`.
    """
    if value is None:
        return "null"
    if isinstance(value, str):
        return _string(value)
    if isinstance(value, dict):
        for key in value:
            if not isinstance(key, str):
                raise CanonicalizationError("object keys must be strings")
        members = [f"{_string(k)}:{canonicalize(value[k])}"
                   for k in sorted(value, key=_key_order)]
        return "{" + ",".join(members) + "}"
    if isinstance(value, (list, tuple)):
        return "[" + ",".join(canonicalize(item) for item in value) + "]"
    # bool must be rejected before int: in Python, bool is a subclass of int.
    raise CanonicalizationError(
        f"{type(value).__name__} is outside the P-9 subset; AD-4 §4 requires numbers as decimal strings")


def payload_hash_document(event_type: str, payload: dict) -> dict:
    """The exact document AD-4 §2 hashes. Nothing else enters `payload_sha256`."""
    return {"event_type": event_type, "payload": payload}


def payload_canonical_string(event_type: str, payload: dict) -> str:
    return canonicalize(payload_hash_document(event_type, payload))


def payload_sha256(event_type: str, payload: dict) -> str:
    """AD-4 §2 `payload_sha256`: lowercase hex SHA-256 over the canonical UTF-8 bytes."""
    return hashlib.sha256(payload_canonical_string(event_type, payload).encode("utf-8")).hexdigest()
