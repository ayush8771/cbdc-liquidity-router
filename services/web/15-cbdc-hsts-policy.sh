#!/bin/sh
# N-3: the deployment-specific HSTS safeguard. Runs from /docker-entrypoint.d BEFORE nginx
# starts, and before 20-envsubst-on-templates.sh renders the configuration.
#
# 3.7-L shipped HSTS with `max-age=60`, no includeSubDomains and no preload, DELIBERATELY: the
# private endpoint is `127.0.0.1`, which is shared with every other local project, so a
# production-length max-age there is a self-inflicted outage for unrelated work (BL-7). That is
# right for loopback and WRONG for any named origin, which is what Gate 4 prerequisite N-3 says.
#
# Rather than waive it, this makes the wrong combination impossible to start:
#
#   WEB_HSTS_ORIGIN   the origin this deployment serves. Unset, or loopback, means the private
#                     stack and nothing is required -- the D-24 default is untouched.
#   WEB_HSTS_MAX_AGE  seconds. A named origin needs at least 31536000 (one year).
#   WEB_HSTS_EXTRA    appended to the directive. A named origin needs `includeSubDomains`.
#
# `preload` is NOT required and NOT recommended: submission is effectively irreversible for the
# whole domain, which is a Gate 4 decision and not a container setting.
#
# It exposes nothing, reads no secret, makes no request and changes no default. Without the TLS
# overlay there is no HSTS header at all and this script has nothing to check.
set -eu

origin="${WEB_HSTS_ORIGIN:-}"
max_age="${WEB_HSTS_MAX_AGE:-}"
extra="${WEB_HSTS_EXTRA:-}"

# No origin declared: the private stack. Loopback is the private stack by name.
case "$origin" in
    "") exit 0 ;;
    http://localhost|http://localhost:*|https://localhost|https://localhost:*) exit 0 ;;
    # The brackets are escaped: unquoted, `[::1]` is a glob character class, not a literal host.
    http://127.*|https://127.*|http://\[::1\]*|https://\[::1\]*) exit 0 ;;
esac

fail() {
    echo "15-cbdc-hsts-policy: REFUSING TO START. $1" >&2
    echo "  WEB_HSTS_ORIGIN=$origin WEB_HSTS_MAX_AGE=${max_age:-<unset>} WEB_HSTS_EXTRA=${extra:-<unset>}" >&2
    echo "  Gate 4 prerequisite N-3: a named origin needs max-age>=31536000 and includeSubDomains." >&2
    exit 1
}

case "$origin" in
    https://*) ;;
    *) fail "a non-loopback origin must be https: HSTS over plaintext is meaningless." ;;
esac

# Unset, empty or non-numeric are all refusals: an unreadable policy is not a policy.
case "$max_age" in
    ""|*[!0-9]*) fail "WEB_HSTS_MAX_AGE must be a number of seconds." ;;
esac
[ "$max_age" -ge 31536000 ] || fail "WEB_HSTS_MAX_AGE=$max_age is shorter than one year (31536000)."

case "$extra" in
    *includeSubDomains*) ;;
    *) fail "WEB_HSTS_EXTRA must contain includeSubDomains (write it as '; includeSubDomains')." ;;
esac

echo "15-cbdc-hsts-policy: $origin, max-age=$max_age$extra"
