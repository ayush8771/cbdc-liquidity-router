# Phase 3.2 development realm

Phase 3.2 development realm (AD10-D3, approved under D-27). Imported by the keycloak service
on first start (--import-realm). It contains NO user and NO secret: the client secret comes
from the mounted secret file through ${OIDC_CLIENT_SECRET}, and the owner creates users by
hand. A user's USERNAME must equal a seeded User.id (for example u-analyst-1), because login
never creates a User row (D-27 R8) and the preferred_username claim is the mapping.

What this enforces on the provider side, so the backend is not the only thing checking:
  * standardFlowEnabled with PKCE S256 REQUIRED (pkce.code.challenge.method)
  * implicit and direct-access (password) grants OFF, so the only route is the code flow
  * one exact redirect URI and one exact web origin: no wildcards
  * a confidential client (publicClient false) with client authentication on
  * no service account, no offline tokens, short-lived codes

This text was a top-level `_comment` key in `realm-cbdc.json`. Keycloak 26.4 refuses to import a
realm carrying an unrecognized field, so it lives here instead; JSON has no comment syntax.
