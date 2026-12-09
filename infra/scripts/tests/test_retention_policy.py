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
    """It must introduce no permission. It MAY quote the grants that already exist.

    §1.1 records a measured finding by quoting `db-roles.sql:293` verbatim, so the check is
    scoped to lines that are not quoting the shipped file.
    """
    lines = [line for line in POLICY.read_text(encoding="utf-8").splitlines()
             if "db-roles.sql" not in line]
    text = re.sub(r"\s+", " ", " ".join(lines)).upper().replace("`", "")
    for pattern in (r"GRANT\s+\w+(\s*\([^)]*\))?\s+ON", r"CREATE\s+ROLE",
                    r"ALTER\s+ROLE", r"DELETE\s+FROM", r"TRUNCATE\s+TABLE",
                    r"CREATE\s+TRIGGER", r"REVOKE\s+\w+\s+ON"):
        found = re.search(pattern, text)
        assert found is None, (f"{found.group(0)}: this document introduces no permission "
                               "and no mechanism")


def test_it_records_the_measured_grant_state_rather_than_the_blanket_claim():
    """The correction of 8 December 2026: `cbdc_retention` is NOT granted nothing.

    Measured live: `db-roles.sql:293` grants it SELECT and DELETE on Session and
    SecurityEvent. The document must say so, because a dozen records say the opposite.
    """
    text = prose()
    assert "NOT granted nothing" in text
    assert 'GRANT SELECT, DELETE ON "Session", "SecurityEvent" TO cbdc_retention' in text
    # And the property that does hold must be stated as what it is: per-table, measured.
    assert "No application role holds `DELETE` or `TRUNCATE`" in text
    assert "must not grant `DELETE` to `cbdc_app`" in text


def test_the_adopted_periods_are_recorded_and_the_rest_stays_undecided():
    text = prose()
    # R-1 is DECIDED: the periods are in the table, and no blank remains.
    assert "`[R-1]`" not in text, "R-1 is decided; no period may still be a placeholder"
    assert "**90 days**" in text and "**365 days**" in text
    assert "pilot + 365" in text.lower() or "pilot + 365 days" in text
    # R-2 to R-5 and the conflicts stay open.
    for decision in ("R-2", "R-3", "R-4", "R-5"):
        assert decision in text, f"{decision} must be stated"
    assert "UNDECIDED" in text
    assert "aspirational and NOT in effect" in text, "AD-10 §6's 90 days must not read as enforced"


def test_every_flagged_conflict_is_numbered_and_explained():
    text = prose()
    for conflict in ("C-1", "C-2", "C-3", "C-4", "C-5", "C-6", "C-7"):
        assert f"**{conflict}**" in text, f"{conflict} must be flagged"
    assert "not computable" in text, "C-1: User has no deactivation timestamp"


# ---- R-5 (option A, 8 December 2026): the grants are KEPT, with these terms held in code ------

INFRA = Path(__file__).resolve().parents[1].parent
LONG_RUNNING = ("backend", "web", "inference", "ingestion", "postgres", "keycloak")


def compose_files():
    return sorted(INFRA.glob("compose*.yaml"))


def test_no_long_running_service_receives_the_retention_credential():
    """R-5 term (3). The one-shot `db-roles` applier MUST have it; nothing that serves may.

    Stated this way because the looser claim -- "no container gets it" -- is false: the applier
    sets the password with ALTER ROLE and then exits.
    """
    import yaml
    holders = []
    for path in compose_files():
        text = path.read_text(encoding="utf-8")
        if path.name == "compose.oidc.yaml":
            text = text.replace("volumes: !reset []", "volumes: []")
        spec = yaml.safe_load(text) or {}
        for name, service in (spec.get("services") or {}).items():
            blob = str(service)
            if "db_retention_password" in blob or "DB_RETENTION_PASSWORD" in blob:
                holders.append(f"{path.name}:{name}")
    assert holders, "the walk found nothing: the applier must receive it, so this is a bug here"
    offenders = [h for h in holders if h.split(":")[1] in LONG_RUNNING]
    assert offenders == [], f"a long-running service would be able to authenticate as cbdc_retention: {offenders}"
    # The two one-shot appliers, which run `apply-db-roles.mjs` and exit: `migrate` in the
    # OIDC overlay and `db-roles` in the review-test overlay. Any other holder is a finding.
    appliers = {"migrate", "db-roles"}
    unexpected = [h for h in holders if h.split(":")[1] not in appliers]
    assert unexpected == [], f"only a one-shot role applier may hold it: {unexpected}"


def test_the_policy_records_r5_as_decided_option_a():
    text = prose()
    assert "R-5" in text and "OPTION A" in text.upper()
    assert "KEEPS" in text.upper() or "are KEPT" in text or "keeps" in text
    # The Session exception is preserved explicitly, not silently.
    assert "AD-10 §5.6" in text and "`Session`" in text
    # And the disclosure must remain: approving the grants does not retract the finding.
    assert "NOT granted nothing" in text


def test_db_roles_sql_is_unchanged_by_the_decision():
    sql = (INFRA / "scripts" / "db-roles.sql").read_text(encoding="utf-8")
    # The two statements R-5 preserves, verbatim.
    assert 'GRANT SELECT, DELETE ON "Session", "SecurityEvent" TO cbdc_retention;' in sql
    assert 'GRANT SELECT, INSERT, UPDATE, DELETE ON "Session" TO cbdc_app;' in sql
    # And nothing was added for retention.
    assert 'TO cbdc_retention' in sql and sql.count("TO cbdc_retention") == 1, (
        "R-5 option A grants nothing new: cbdc_retention must appear in exactly one GRANT"
    )
