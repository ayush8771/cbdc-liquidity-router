import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Phase 3.2-S1 (AD-10 §5.2, authorized by D-26 for this slice only). Vitest runs from
// services/web. The template is rendered by the nginx image's entrypoint (envsubst), so the
// substitution is done here too: the headers must survive it. Needs no Docker and no stack.
//
// This is the cheap "must not ship" guard. It cannot prove Nginx emits anything; the live
// assertions are in infra/testing/nginx_sse/run_checks.py, which boots the real template in the
// pinned image.
const templatePath = resolve(process.cwd(), "nginx.conf.template");
const raw = readFileSync(templatePath, "utf8");
const rendered = raw.replace(/\$\{(\w+)\}/g, (_m, name: string) =>
  ({ BACKEND_HOST: "backend", BACKEND_PORT: "4000", IDP_HOST: "keycloak", IDP_PORT: "8080", NGINX_LOCAL_RESOLVERS: "127.0.0.11" })[name] ?? "",
);

/**
 * The config as Nginx reads it: comments removed, each statement on its own entry with the brace
 * depth it sits at. A `#` inside a quoted value is not a comment, and a statement may be spread
 * over several lines, so this scans characters instead of matching lines - a line-based match
 * silently skips a directive it cannot parse, which is the one thing this file must never do.
 */
function statements(): { text: string; depth: number }[] {
  const found: { text: string; depth: number }[] = [];
  let depth = 0;
  let current = "";
  let quote: string | null = null;
  let comment = false;
  for (const ch of rendered) {
    if (comment) {
      if (ch === "\n") comment = false;
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "#") {
      comment = true;
    } else if (ch === ";" || ch === "{" || ch === "}") {
      const text = current.trim();
      if (text) found.push({ text, depth });
      current = "";
      if (ch === "{") depth += 1;
      if (ch === "}") depth -= 1;
    } else {
      current += ch === "\n" ? " " : ch;
    }
  }
  const leftover = current.trim();
  // Nothing may follow the last statement: an unterminated directive would be invisible below.
  expect(leftover, `unterminated text at the end of ${templatePath}`).toBe("");
  expect(quote, "an unclosed quote in nginx.conf.template").toBeNull();
  return found;
}

const allStatements = statements();

interface Directive {
  name: string;
  value: string;
  /** Brace depth of the enclosing block: 1 is server level, 2 or more is a location or `if`. */
  depth: number;
  /** Without `always`, Nginx omits the header on 4xx and 5xx responses. */
  always: boolean;
}

/**
 * Every `add_header` in the rendered config, with the brace depth it sits at. Depth is counted
 * rather than matched on indentation, because Nginx REPLACES rather than merges add_header: a
 * directive in any nested block drops every server-level one, and re-indenting the file must not
 * be able to hide that.
 */
function directives(): Directive[] {
  return allStatements
    .filter((s) => /^add_header(\s|$)/.test(s.text))
    .map(({ text, depth }) => {
      const match = text.match(/^add_header\s+(\S+)\s+(.*?)(\s+always)?$/);
      // Every add_header statement must parse. An unparsed one would otherwise be left out of the
      // depth and duplicate checks below, which is how a directive hides in a location block.
      expect(match, `could not parse the directive \`${text}\``).not.toBeNull();
      return {
        name: match?.[1] ?? "",
        value: (match?.[2] ?? "").replace(/^"|"$/g, ""),
        depth,
        always: match?.[3] !== undefined,
      };
    });
}

const all = directives();
/** The config without comments: what Nginx acts on, for the "must not ship" assertions. */
const config = allStatements.map((s) => s.text).join(";") + ";";

/** The one value of `add_header <name> …;`. Fails when the directive is absent or repeated. */
function header(name: string): string {
  const matches = all.filter((d) => d.name === name);
  // One only: Nginx emits every occurrence, and browsers treat a conflicting duplicate
  // X-Frame-Options or CSP as invalid, which removes the protection entirely.
  expect(matches, `expected exactly one add_header ${name}`).toHaveLength(1);
  return matches[0]?.value ?? "";
}

/** `default-src 'self'; script-src 'self'` -> ["default-src 'self'", "script-src 'self'"]. */
function policyDirectives(value: string): string[] {
  return value.split(";").map((part) => part.trim()).filter(Boolean);
}

describe("web response security headers (AD-10 §5.2, slice 3.2-S1)", () => {
  it("renders with no placeholder left and no empty substitution", () => {
    expect(config).not.toContain("${");
    expect(config).toContain("http://backend:4000");
  });

  it("sets every add_header at server level, so none of them is dropped", () => {
    // Depth 1 is inside `server {`. Anything deeper is a location or an `if`, and would drop the
    // rest. The count also proves the walk actually found the directives.
    expect(all.length).toBeGreaterThanOrEqual(5);
    expect(all.filter((d) => d.depth !== 1)).toEqual([]);
  });

  it("marks every add_header `always`, so error responses carry them too", () => {
    expect(all.filter((d) => !d.always).map((d) => d.name)).toEqual([]);
  });

  it("sets the enforced headers", () => {
    // X-Frame-Options is enforced because frame-ancestors is NOT enforced in a report-only policy.
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Referrer-Policy")).toBe("no-referrer");
    const permissions = policyDirectives(header("Permissions-Policy").replace(/,/g, ";"));
    for (const feature of ["accelerometer", "camera", "display-capture", "geolocation", "gyroscope",
      "magnetometer", "microphone", "payment", "usb"]) {
      expect(permissions).toContain(`${feature}=()`);
    }
    // Every listed feature is denied outright: no allow-list entry slips in.
    expect(permissions.filter((p) => !p.endsWith("=()"))).toEqual([]);
  });

  it("sets the CSP ENFORCED, as exactly the §5.2 directive set", () => {
    // Phase 3.2 (AD10-D6, approved under D-27): the same policy, enforced. The
    // directive list below is unchanged from the report-only slice, so a run
    // that was clean in report-only mode cannot start failing because the
    // policy widened or narrowed with the switch.
    // Exact equality, not substring: `script-src 'self'` is a substring of
    // `script-src 'self' * blob:`, so toContain would accept a wildcard widening.
    expect(policyDirectives(header("Content-Security-Policy")).sort()).toEqual([
      "base-uri 'none'",
      "connect-src 'self'",
      "default-src 'self'",
      "font-src 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "img-src 'self' data:",
      "object-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
    ].sort());
    // The report-only header is gone: one policy, enforced, so a violation
    // cannot be reported-but-allowed.
    expect(all.map((d) => d.name)).not.toContain("Content-Security-Policy-Report-Only");
  });

  it("ships no reporting destination, no IdP origin and no unsafe-* source", () => {
    const csp = header("Content-Security-Policy");
    // An off-host collector would be egress (D-26 §2.1 item 1); AD-10's `<IdP origin>` is open.
    expect(csp).not.toMatch(/report-uri|report-to/);
    expect(csp).not.toContain("http");
    expect(csp).not.toContain("unsafe-");
    expect(config).not.toMatch(/report_to|Reporting-Endpoints/);
  });

  // D-F5: neither /metrics nor /ready is served on the origin this file defines. The
  // observability surface is a second listener on the backend container's loopback
  // (src/metrics/surface.ts), so it was never proxied -- but that rests on `location /` not
  // matching those paths, and `location /` serves the app. These refusals make it structural.
  it("refuses /metrics and /ready at the origin, and proxies neither", () => {
    expect(config).toContain("location = /metrics;access_log off;return 404");
    expect(config).toContain("location = /ready;access_log off;return 404");
    // Named nowhere else: not in a proxy_pass, not in a rewrite, not in an upstream.
    const mentions = allStatements.filter((s) => /\/metrics|\/ready\b/.test(s.text));
    expect(mentions.map((s) => s.text)).toEqual(["location = /metrics", "location = /ready"]);
    // The refusing locations declare no add_header, so the server-level set still applies to
    // their 404s (nginx REPLACES rather than merges) -- covered by the depth test above.
  });

  it("adds no HSTS and no upgrade-insecure-requests", () => {
    // No TLS exists (AD10-D8 unapproved) and the stack is plain HTTP on loopback.
    expect(all.map((d) => d.name)).not.toContain("Strict-Transport-Security");
    expect(config).not.toContain("upgrade-insecure-requests");
  });
});
