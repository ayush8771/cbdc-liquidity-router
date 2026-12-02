import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Phase 3.2-S1 (AD-10 §5.2, authorized by D-26 for this slice only). Vitest runs from
// services/web. The template is rendered by the nginx image's entrypoint (envsubst), so the
// substitution is done here too: the headers must survive it. Needs no Docker and no stack.
const templatePath = resolve(process.cwd(), "nginx.conf.template");
// Comment lines are dropped first: they name the directives this slice must NOT ship.
const template = readFileSync(templatePath, "utf8")
  .split(/\r?\n/)
  .filter((line) => !line.trim().startsWith("#"))
  .join("\n");
const rendered = template.replace(/\$\{(\w+)\}/g, (_m, name: string) =>
  ({ BACKEND_HOST: "backend", BACKEND_PORT: "4000", NGINX_LOCAL_RESOLVERS: "127.0.0.11" })[name] ?? "",
);

/** The value of `add_header <name> …;` in the rendered config, quotes stripped. */
function header(name: string): string | undefined {
  const m = rendered.match(new RegExp(`^\\s*add_header\\s+${name}\\s+(.*?)\\s+always;\\s*$`, "m"));
  return m ? m[1].replace(/^"|"$/g, "") : undefined;
}

describe("web response security headers (AD-10 §5.2, slice 3.2-S1)", () => {
  it("renders with no placeholder left and no empty substitution", () => {
    expect(rendered).not.toContain("${");
    expect(rendered).toContain("http://backend:4000");
  });

  it("sets the enforced headers", () => {
    // X-Frame-Options is enforced because frame-ancestors is NOT enforced in a report-only policy.
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Referrer-Policy")).toBe("no-referrer");
    const permissions = header("Permissions-Policy");
    expect(permissions).toBeDefined();
    for (const feature of ["camera", "microphone", "geolocation", "payment", "usb", "display-capture"]) {
      expect(permissions).toContain(`${feature}=()`);
    }
  });

  it("sets the CSP in report-only mode with every §5.2 directive", () => {
    const csp = header("Content-Security-Policy-Report-Only");
    expect(csp).toBeDefined();
    for (const directive of [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "connect-src 'self'",
      "img-src 'self' data:",
      "font-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ]) {
      expect(csp).toContain(directive);
    }
    // Report-only until a browser run shows zero violations; an enforcing header is a later slice.
    expect(rendered).not.toMatch(/add_header\s+Content-Security-Policy\s/);
  });

  it("ships no reporting destination, no IdP origin and no unsafe-* source", () => {
    const csp = header("Content-Security-Policy-Report-Only") ?? "";
    // An off-host collector would be egress (D-26 §2.1 item 1); AD-10's `<IdP origin>` is open.
    expect(csp).not.toMatch(/report-uri|report-to/);
    expect(csp).not.toContain("http");
    expect(csp).not.toContain("unsafe-");
    expect(rendered).not.toMatch(/report_to|Reporting-Endpoints/);
  });

  it("adds no HSTS and no upgrade-insecure-requests", () => {
    // No TLS exists (AD10-D8 unapproved) and the stack is plain HTTP on loopback.
    expect(rendered).not.toMatch(/Strict-Transport-Security/i);
    expect(rendered).not.toContain("upgrade-insecure-requests");
  });

  it("sets add_header only at server level, so none of them is dropped", () => {
    // Nginx replaces rather than merges add_header: one in a location kills every server-level one.
    const afterFirstLocation = rendered.slice(rendered.indexOf("    location "));
    expect(afterFirstLocation).not.toContain("add_header");
  });
});
