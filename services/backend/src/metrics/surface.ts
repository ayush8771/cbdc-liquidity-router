import http from "node:http";
import { isLoopbackHost } from "../config/config.js";
import type { Logger } from "../logger.js";
import type { Registry } from "./registry.js";

// The metrics surface (Phase 3.7-S, S1; AD-8 §7.1, §7.4).
//
// Owner decision Q-7: in-process instruments on a LOOPBACK-ONLY listener, off
// by default. It is a SECOND listener, not a route on the API:
//   - it never passes through Nginx, so no `/metrics` path exists on the
//     published origin and the surface is unreachable from the browser;
//   - it refuses to listen on anything but a loopback address, so publishing
//     it beyond this host would need a code change, not a setting (Gate 4
//     governs every exposure beyond the private environment, and stays CLOSED);
//   - it carries no authentication because it carries no authority: it answers
//     GET /metrics and GET /ready and nothing else, with no parameter, no body
//     and no state change anywhere.
//
// It cannot affect routing (AD-6 T-1): it reads counters, and the API server,
// the engine client and the database are not in scope here at all. A scrape
// that fails, hangs or is never made changes no response of the API.

export const DEFAULT_SURFACE_PORT = 9464;
export const EXPOSITION_CONTENT_TYPE = "text/plain; version=0.0.4; charset=utf-8";

export interface SurfaceOptions {
  registry: Registry;
  logger: Logger;
  /** Loopback only; anything else is refused at construction. */
  host?: string;
  port?: number;
  /** Refreshes the gauges just before an exposition is rendered. */
  collect?: () => void;
  /** Readiness of the observation path, for GET /ready. */
  ready?: () => { ready: boolean; detail: Readonly<Record<string, unknown>> };
}

export class SurfaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SurfaceError";
  }
}

export interface Surface {
  listen(): Promise<{ host: string; port: number }>;
  close(): Promise<void>;
}

/** Answers one request. Exported so a test needs no socket. */
export function handle(
  options: Pick<SurfaceOptions, "registry" | "collect" | "ready">,
  method: string | undefined,
  url: string | undefined,
): { status: number; contentType: string; body: string } {
  const path = (url ?? "/").split("?")[0];
  if (method !== "GET" && method !== "HEAD") {
    return { status: 405, contentType: "text/plain; charset=utf-8", body: "method not allowed\n" };
  }
  if (path === "/metrics") {
    options.collect?.();
    return { status: 200, contentType: EXPOSITION_CONTENT_TYPE, body: options.registry.render() };
  }
  if (path === "/ready") {
    const probe = options.ready?.() ?? { ready: true, detail: {} };
    return {
      status: probe.ready ? 200 : 503,
      contentType: "application/json; charset=utf-8",
      body: `${JSON.stringify({ ready: probe.ready, ...probe.detail })}\n`,
    };
  }
  return { status: 404, contentType: "text/plain; charset=utf-8", body: "not found\n" };
}

export function createSurface(options: SurfaceOptions): Surface {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? DEFAULT_SURFACE_PORT;
  if (!isLoopbackHost(host)) {
    throw new SurfaceError(
      `the metrics surface listens on loopback only (Q-7); ${host} is not a loopback address. ` +
        "Exposing it beyond this host is Gate 4, which is CLOSED.",
    );
  }
  const server = http.createServer((req, res) => {
    const answer = handle(options, req.method, req.url);
    res.writeHead(answer.status, { "content-type": answer.contentType, "cache-control": "no-store" });
    res.end(req.method === "HEAD" ? undefined : answer.body);
  });
  // A scrape must never hold the process open at shutdown (AD-8 §8.2).
  server.keepAliveTimeout = 1000;

  return {
    listen: () =>
      new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          options.logger.info("metrics surface listening", { host, port });
          resolve({ host, port });
        });
      }),
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}
