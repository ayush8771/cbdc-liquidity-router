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
// Comment lines are dropped first: they name the directives this slice must NOT ship.
const template = readFileSync(templatePath, "utf8")
  .split(/\r?\n/)
  .filter((line) => !line.trim().startsWith("#"))
  .join("\n");
const rendered = template.replace(/\$\{(\w+)\}/g, (_m, name: string) =>
  ({ BACKEND_HOST: "backend", BACKEND_PORT: "4000", NGINX_LOCAL_RESOLVERS: "127.0.0.11" })[name] ?? "",
);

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
  const found: Directive[] = [];
  let depth = 0;
  for (const line of rendered.split("\n")) {
    const match = line.match(/^\s*add_header\s+(\S+)\s+(.*?)\s*(always)?;\s*$/);
    if (match) {
      found.push({
        name: match[1] ?? "",
        value: (match[2] ?? "").replace(/^"|"$/g, ""),
        depth,
        always: match[3] === "always",
      });
    }
    depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
  }
  return found;
}

const all = directives();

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
    expect(rendered).not.toContain("${");
    expect(rendered).toContain("http://backend:4000");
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

  it("sets the CSP in report-only mode, as exactly the §5.2 directive set", () => {
    // Exact equality, not substring: `script-src 'self'` is a substring of
    // `script-src 'self' * blob:`, so toContain would accept a wildcard widening.
    expect(policyDirectives(header("Content-Security-Policy-Report-Only")).sort()).toEqual([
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
    // Report-only until a browser run shows zero violations; enforcing it is a later slice.
    expect(all.map((d) => d.name)).not.toContain("Content-Security-Policy");
  });

  it("ships no reporting destination, no IdP origin and no unsafe-* source", () => {
    const csp = header("Content-Security-Policy-Report-Only");
    // An off-host collector would be egress (D-26 §2.1 item 1); AD-10's `<IdP origin>` is open.
    expect(csp).not.toMatch(/report-uri|report-to/);
    expect(csp).not.toContain("http");
    expect(csp).not.toContain("unsafe-");
    expect(rendered).not.toMatch(/report_to|Reporting-Endpoints/);
  });

  it("adds no HSTS and no upgrade-insecure-requests", () => {
    // No TLS exists (AD10-D8 unapproved) and the stack is plain HTTP on loopback.
    expect(all.map((d) => d.name)).not.toContain("Strict-Transport-Security");
    expect(rendered).not.toContain("upgrade-insecure-requests");
  });
});
