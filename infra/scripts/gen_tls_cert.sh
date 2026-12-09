#!/usr/bin/env bash
# Phase 3.7-L S1/S2: generate the private TLS material, OUTSIDE the checkout (Q-1, BL-1).
#
#   infra/scripts/gen_tls_cert.sh <directory> [kind] [cn]
#
# kind (default `good`): good | expired | wronghost | untrusted
#   good       a certificate signed by a CA also written here, valid 1 day
#   expired    the same CA, validity already past
#   wronghost  the same CA, a subject that does not match [cn]
#   untrusted  self-signed: a CA nothing trusts
#
# It writes server.crt, server.key and — except for `untrusted` — ca.crt, and nothing else.
# The directory must be OUTSIDE the repository: a key in the checkout would be unrecoverable
# from history. Validity is 1 day, so material left behind stops working on its own.
set -euo pipefail

# Git Bash rewrites any argument that looks like a POSIX path. An X.509 subject is not one:
# without this, `/CN=x` reaches openssl as `C:/Program Files/Git/CN=x`. Harmless elsewhere.
export MSYS2_ARG_CONV_EXCL='/CN='

# 3.7-L L-12: `openssl x509 -not_before/-not_after`, which only the `expired` kind uses, exists
# from OpenSSL 3.5. Ubuntu 24.04 runners ship 3.0.13, which is why the phase3-hardening `tls` and
# `faults` jobs could not run (run 47993494354). CBDC_OPENSSL_IMAGE names a PINNED container image
# whose openssl is used instead of the host's; the workflow sets it and verifies the version
# inside the image before any check runs.
#
# It is a REPLACEMENT, not a fallback: when the variable is set, every openssl invocation below
# goes to that image, and a failure to run it fails this script. Nothing is skipped and no
# certificate is produced by a weaker route. The image is used only to make TEST material; no
# service path touches it.
#
# Every openssl argument that is a path lives under "$abs", which is bind-mounted at the SAME
# path inside the container, so the command line needs no rewriting. --network none: certificate
# generation needs no network, and this makes that structural.
if [ -n "${CBDC_OPENSSL_IMAGE:-}" ]; then
  openssl() {
    case "$abs" in
      /*) ;;
      *) echo "CBDC_OPENSSL_IMAGE needs a POSIX absolute output directory; got '$abs'. Unset it" \
              "and use a host openssl >= 3.5 on this platform." >&2; return 2 ;;
    esac
    # MSYS_NO_PATHCONV: Git Bash would rewrite the mount and -w into Windows paths, which the
    # daemon refuses. No effect on Linux, where this delegation is actually used.
    MSYS_NO_PATHCONV=1 docker run --rm --network none -u "$(id -u):$(id -g)" \
      -v "$abs:$abs" -w "$abs" "$CBDC_OPENSSL_IMAGE" "$@"
  }
fi

dir=${1:?usage: gen_tls_cert.sh <directory outside the checkout> [good|expired|wronghost|untrusted] [cn]}
kind=${2:-good}
cn=${3:-localhost}
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)

refuse() { echo "refusing $1: TLS material must be generated outside the checkout (BL-1)" >&2; exit 2; }
# Resolved WITHOUT creating anything: walk up to the first existing ancestor, resolve that with
# `cd`, then re-append the rest. A plain string comparison is not enough — the first version of
# this check was handed a Windows-style path by a caller on this platform, missed, and left an
# empty directory in the checkout before the second check caught it. `cd` normalises every form
# a caller can pass, including `..` and a symlink.
target=$dir
rest=""
while [ -n "$target" ] && [ "$target" != "/" ] && [ "$target" != "." ] && [ ! -d "$target" ]; do
  rest="$(basename "$target")${rest:+/$rest}"
  target="$(dirname "$target")"
done
abs="$(cd "$target" 2>/dev/null && pwd -P)${rest:+/$rest}"
case "$abs/" in
  "$repo"/*) refuse "$abs" ;;
esac
mkdir -p "$abs"

# Subject alternative names: a modern client ignores the common name entirely, so a
# certificate without a matching SAN is a `wronghost` certificate whatever its CN says.
san="DNS:$cn"
if [ "$cn" = localhost ]; then san="DNS:localhost,IP:127.0.0.1"; fi
if [ "$kind" = wronghost ]; then cn=not-the-host.invalid; san="DNS:not-the-host.invalid"; fi

days=1
start=""
if [ "$kind" = expired ]; then start="-not_before 20200101000000Z -not_after 20200102000000Z"; fi

if [ "$kind" = untrusted ]; then
  # Self-signed: the chain terminates in a certificate no store holds, which is what
  # makes it untrusted rather than merely wrong.
  openssl req -x509 -newkey rsa:2048 -nodes -keyout "$abs/server.key" -out "$abs/server.crt" \
    -subj "/CN=$cn" -addext "subjectAltName=$san" -days "$days" >/dev/null 2>&1
else
  openssl req -x509 -newkey rsa:2048 -nodes -keyout "$abs/ca.key" -out "$abs/ca.crt" \
    -subj "/CN=cbdc-local-test-ca" -days "$days" >/dev/null 2>&1
  openssl req -newkey rsa:2048 -nodes -keyout "$abs/server.key" -out "$abs/server.csr" \
    -subj "/CN=$cn" >/dev/null 2>&1
  # A real file, not process substitution: /dev/fd/NN is not openable by openssl on Windows.
  echo "subjectAltName=$san" > "$abs/ext.cnf"
  # shellcheck disable=SC2086  # $start is a deliberate pair of options or nothing
  openssl x509 -req -in "$abs/server.csr" -CA "$abs/ca.crt" -CAkey "$abs/ca.key" \
    -out "$abs/server.crt" -extfile "$abs/ext.cnf" ${start:--days $days} >/dev/null 2>&1
  rm -f "$abs/server.csr" "$abs/ca.key" "$abs/ext.cnf"
fi
chmod 600 "$abs/server.key"
chmod 644 "$abs/server.crt"
echo "$abs"
