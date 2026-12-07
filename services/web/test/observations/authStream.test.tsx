import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../../src/auth/AuthProvider";
import { useAuth, type AuthContextValue } from "../../src/auth/AuthContext";
import { useObservationSession } from "../../src/auth/observationSession";
import { createTokenStore } from "../../src/auth/tokenStore";
import { TEST_USER } from "../renderRoute";

const STREAM = "/api/rt/v1/observations/stream";

type Pending = { url: string; init: RequestInit; respond: (r: Response) => void };

/** A fetch that answers /auth/me at once and holds every stream request until the test answers it. */
function harness(token: string | null = "tok-1") {
  const pending: Pending[] = [];
  const fetchImpl = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/api/v1/auth/me")) return Promise.resolve(new Response(JSON.stringify(TEST_USER), { status: 200 }));
    return new Promise<Response>((resolve) => pending.push({ url, init: init ?? {}, respond: resolve }));
  }) as unknown as typeof fetch;

  const store = createTokenStore(() => null);
  if (token) store.set(token);
  let ctx!: AuthContextValue;
  const Probe = () => {
    ctx = useAuth();
    return <p>{ctx.status}:{ctx.sessionNotice ?? "none"}</p>;
  };
  const view = render(
    <AuthProvider store={store} fetchImpl={fetchImpl}>
      <Probe />
    </AuthProvider>,
  );
  return { pending, fetchImpl, store, view, ctx: () => ctx };
}

const signedIn = async (h: ReturnType<typeof harness>) => waitFor(() => expect(h.ctx().status).toBe("signedIn"));

describe("AuthContext.openObservationStream (AD-1 §3.3.4)", () => {
  // Phase 3.5-S2 (authorization §9.1) adds `postContextClaim` as the SECOND
  // narrow capability. The property under test is unchanged and is the point of
  // AD-6 B-8: the exposed set is a closed, enumerated list, and `api` is not in
  // it. A third capability cannot appear without this assertion failing.
  it("useObservationSession exposes only the status, the stream opener and the claim sender, never the API client", async () => {
    const store = createTokenStore(() => null);
    store.set("tok");
    const fetchImpl = (() => Promise.resolve(new Response(JSON.stringify(TEST_USER), { status: 200 }))) as unknown as typeof fetch;
    let seen: ReturnType<typeof useObservationSession> | undefined;
    const Probe = () => {
      seen = useObservationSession();
      return null;
    };
    render(
      <AuthProvider store={store} fetchImpl={fetchImpl}>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(seen?.status).toBe("signedIn"));
    expect(Object.keys(seen!).sort()).toEqual(["openObservationStream", "postContextClaim", "status"]);
    expect(typeof seen!.openObservationStream).toBe("function");
    expect(typeof seen!.postContextClaim).toBe("function");
    expect(seen!).not.toHaveProperty("api");
    expect(seen!).not.toHaveProperty("signIn");
  });

  it("sends a same-origin GET with the bearer token in a header only, and no replay header", async () => {
    const h = harness();
    await signedIn(h);
    const signal = new AbortController().signal;
    void h.ctx().openObservationStream(signal);
    await waitFor(() => expect(h.pending).toHaveLength(1));
    const { url, init } = h.pending[0] as Pending;
    expect(new URL(url).pathname).toBe(STREAM);
    expect(new URL(url).origin).toBe(window.location.origin);
    expect(url).not.toContain("tok-1");
    expect(new URL(url).search).toBe("");
    expect(init.method).toBe("GET");
    // Phase 3.5-S adds the AD7-D7(a) version-negotiation header; nothing else changes.
    expect(init.headers).toEqual({
      Accept: "text/event-stream",
      "X-Observations-Protocol-Accept": "1.0, 1.1",
      Authorization: "Bearer tok-1",
    });
    expect(init).toMatchObject({ credentials: "omit", redirect: "error", cache: "no-store" });
    expect(Object.keys(init.headers as object).map((k) => k.toLowerCase())).not.toContain("last-event-id");
  });

  it("ends the session on a 401, like any other request", async () => {
    const h = harness();
    await signedIn(h);
    const result = h.ctx().openObservationStream(new AbortController().signal);
    await waitFor(() => expect(h.pending).toHaveLength(1));
    await act(async () => {
      h.pending[0]?.respond(new Response("", { status: 401 }));
      await result;
    });
    await waitFor(() => expect(h.view.container.textContent).toBe("signedOut:expired"));
    expect(h.store.get()).toBeNull();
  });

  it("returns a non-401 error response to the caller without ending the session", async () => {
    const h = harness();
    await signedIn(h);
    const result = h.ctx().openObservationStream(new AbortController().signal);
    await waitFor(() => expect(h.pending).toHaveLength(1));
    h.pending[0]?.respond(new Response("", { status: 429 }));
    expect((await result).status).toBe(429);
    expect(h.ctx().status).toBe("signedIn");
  });

  it("aborts an in-flight attempt on sign-out, and drops a late 401 without a session notice", async () => {
    const h = harness();
    await signedIn(h);
    const controller = new AbortController();
    const result = h.ctx().openObservationStream(controller.signal);
    const settled = result.then(() => "resolved", (e: unknown) => (e as Error).name);
    await waitFor(() => expect(h.pending).toHaveLength(1));
    const attemptSignal = (h.pending[0]?.init.signal ?? null) as AbortSignal;

    act(() => h.ctx().signOut());
    expect(attemptSignal.aborted).toBe(true);

    h.pending[0]?.respond(new Response("", { status: 401 })); // a fetch that ignored the abort
    expect(await settled).toBe("AbortError");
    await waitFor(() => expect(h.view.container.textContent).toBe("signedOut:none"));
  });

  it("does not let a late 401 from an earlier session sign out its replacement", async () => {
    const h = harness();
    await signedIn(h);
    const first = h.ctx().openObservationStream(new AbortController().signal);
    const settled = first.then(() => "resolved", (e: unknown) => (e as Error).name);
    await waitFor(() => expect(h.pending).toHaveLength(1));

    act(() => h.ctx().signOut());
    let signIn!: Promise<unknown>;
    await act(async () => {
      signIn = h.ctx().signIn("tok-2");
      await signIn;
    });
    expect(h.ctx().status).toBe("signedIn");

    h.pending[0]?.respond(new Response("", { status: 401 }));
    expect(await settled).toBe("AbortError");
    expect(h.ctx().status).toBe("signedIn");
    expect(h.store.get()).toBe("tok-2");
  });

  it("forwards the caller's abort to the request", async () => {
    const h = harness();
    await signedIn(h);
    const controller = new AbortController();
    void h.ctx().openObservationStream(controller.signal).catch(() => {});
    await waitFor(() => expect(h.pending).toHaveLength(1));
    const attemptSignal = h.pending[0]?.init.signal as AbortSignal;
    expect(attemptSignal.aborted).toBe(false);
    controller.abort();
    expect(attemptSignal.aborted).toBe(true);
  });

  it("does not touch the API client: its calls still go to /api/v1 only", async () => {
    const h = harness();
    await signedIn(h);
    const calls = (h.fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => new URL(String(c[0])).pathname);
    expect(calls).toEqual(["/api/v1/auth/me"]);
  });
});
