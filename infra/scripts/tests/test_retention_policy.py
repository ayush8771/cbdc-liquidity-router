"""D-F3: the retention position covers every table, and introduces no permission.

Static, no Docker. Two things are worth a test rather than a reading:

1. **drift** — a new table added to `schema.prisma` without a retention row is exactly how a
   schedule becomes untrue, and nothing else would catch it;
2. **that the document stays a document** — it must grant nothing, create no role and write no
   SQL, because its whole argument is that append-only-by-privilege is the control.
"""
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
POLICY = REPO / "docs" / "PHASE3_RETENTION_POLICY.md"
SCHEMA = REPO / "services" / "backend" / "prisma" / "schema.prisma"


def models() -> list:
    return re.findall(r"^model\s+(\w+)\s*\{", SCHEMA.read_text(encoding="utf-8"), re.MULTILINE)


def test_the_schema_has_models_to_check():
    assert len(models()) >= 17, "the walk found nothing: the regex, not the schema, is wrong"


def test_every_table_has_a_retention_row():
    text = prose()
    missing = [name for name in models() if f"`{name}`" not in text]
    assert missing == [], f"no retention position for {missing}: add a row to §3"


def prose() -> str:
    """The document as one line, so an assertion is not defeated by where a line wrapped."""
    return re.sub(r"\s+", " ", POLICY.read_text(encoding="utf-8"))


def test_the_document_grants_nothing_and_deletes_nothing():
    # SQL-SHAPED statements, not the words: the document has to be able to SAY "must not grant
    # DELETE to cbdc_app", which a bare word check forbids. These patterns are what a statement
    # that actually changed something would look like.
    text = prose().upper().replace("`", "")
    for pattern in (r"\bGRANT\s+\w+(\s*\([^)]*\))?\s+ON\b", r"\bCREATE\s+ROLE\b",
                    r"\bALTER\s+ROLE\b", r"\bDELETE\s+FROM\b", r"\bTRUNCATE\s+TABLE\b",
                    r"\bCREATE\s+TRIGGER\b", r"\bREVOKE\s+\w+\s+ON\b"):
        found = re.search(pattern, text)
        assert found is None, (f"{found.group(0) if found else pattern}: this document "
                               "introduces no permission and no mechanism")


def test_it_keeps_cbdc_retention_granted_nothing_and_refuses_delete_to_cbdc_app():
    text = prose()
    assert "`cbdc_retention` stays **granted nothing**" in text
    assert "must not grant `DELETE` to `cbdc_app`" in text


def test_the_undecided_parts_are_marked_as_undecided():
    text = prose()
    # The periods must stay visibly blank until R-1 is decided: a plausible-looking number in
    # that column would read as a policy in force.
    assert text.count("`[R-1]`") >= 10
    for decision in ("R-1", "R-2", "R-3", "R-4"):
        assert f"**{decision} —" in text, f"{decision} must be stated as an exact owner decision"
    assert "aspirational and NOT in effect" in text, \
        "AD-10 §6's 90 days must not read as enforced"
    assert "`[R-1]`" in text and "__________" in text, \
        "R-1 and R-2 must leave a visible blank, not a plausible-looking value"
