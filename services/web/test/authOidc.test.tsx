import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/auth/AuthProvider";
import { useAuth } from "../src/auth/AuthContext";
import { CSRF_HEADER, LOGIN_PATH } from "../src/auth/authMode";
import { tokenStore } from "../src/auth/tokenStore";

// The cookie-session path in the browser (API contract v0.5 §2, §4, §7;
// D-27 R7). The dev-mode behaviour of v0.4 is covered by test/auth.test.tsx
// and is unchanged.

const ME = {
  userId: "u-analyst-1",
  email: "analyst@example.test",
  role: "analyst",
  authMode: "oidc",
  permissions: { experimentalPolicies: true },
};

type Call = { url: string; init: RequestInit };

/** A fetch double that records every call and answers from a queue. */
function fetchDouble(answers: Array<() => Response>) {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    const next = answers.shift();
    if (next === undefined) throw new Error(`unexpected request to ${String(input)}`);
    return next();
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const envelope = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, message: code, details: {}, requestId: "r" } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** Renders the provider in oidc mode and exposes the context for assertions. */
function renderOidc(options: { fetchImpl: typeof fetch; navigate?: (url: string) => void }) {
  const seen: { value: ReturnType<typeof useAuth> | null } = { value: null };
  function Probe() {
    const auth = useAuth();
    seen.value = auth;
    return <span data-testid="status">{auth.status}</span>;
  }
  const view = render(
    <AuthProvider authMode="oidc" fetchImpl={options.fetchImpl} navigate={options.navigate}>
      <Probe />
    </AuthProvider>,
  );
  return Object.assign(seen, { unmount: view.unmount });
}

beforeEach(() => {
  globalThis.sessionStorage.clear();
  tokenStore.clear();
});

describe("oidc mode: requests carry the cookie, not a token", () => {
  it("restores the session by asking /auth/me, with no Authorization header", async () => {
    const { impl, calls } = fetchDouble([() => json(ME)]);
    const seen = renderOidc({ fetchImpl: impl });

    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedIn"));
    expect(seen.value?.user?.userId).toBe("u-analyst-1");
    expect(seen.value?.authMode).toBe("oidc");

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain("/api/v1/auth/me");
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
    // Contract v0.5 §2: the cookie is the credential, same-origin only.
    expect(calls[0]!.init.credentials).toBe("same-origin");
  });

  it("asks even with nothing in sessionStorage: only the server knows", async () => {
    // The cookie is HttpOnly, so there is nothing local to look for.
    const { impl, calls } = fetchDouble([() => json(ME)]);
    renderOidc({ fetchImpl: impl });
    await waitFor(() => expect(calls).toHaveLength(1));
  });

  it("adds the CSRF header to a POST, and never to a GET", async () => {
    const { impl, calls } = fetchDouble([() => json(ME), () => json({ ok: true }), () => json({ ok: true })]);
    const seen = renderOidc({ fetchImpl: impl });
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedIn"));

    await seen.value!.api.post("/transactions", { a: 1 });
    await seen.value!.api.get("/meta");

    const post = calls[1]!.init.headers as Record<string, string>;
    const get = calls[2]!.init.headers as Record<string, string>;
    expect(post[CSRF_HEADER]).toBe("fetch");
    expect(get[CSRF_HEADER]).toBeUndefined();
  });

  it("ends the session on a 401 even though no token exists (R7)", async () => {
    const { impl } = fetchDouble([() => json(ME), () => envelope(401, "UNAUTHENTICATED")]);
    const seen = renderOidc({ fetchImpl: impl });
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedIn"));

    await expect(seen.value!.api.get("/meta")).rejects.toThrow();
    // Keying expiry on token presence would have left a cookie session
    // permanently "signed in" after the server had ended it.
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedOut"));
    expect(seen.value?.sessionNotice).toBe("expired");
  });
});

describe("oidc mode: sign-in and sign-out", () => {
  it("starts sign-in as a plain navigation to the backend", async () => {
    const navigate = vi.fn();
    const { impl } = fetchDouble([() => envelope(401, "UNAUTHENTICATED")]);
    const seen = renderOidc({ fetchImpl: impl, navigate });
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedOut"));

    seen.value!.startSignIn();
    // Contract v0.5 §3: a top-level navigation, never a form submit, so CSP
    // form-action 'self' needs no identity-provider origin.
    expect(navigate).toHaveBeenCalledWith(LOGIN_PATH);
  });

  it("signs out through the backend, with the CSRF header and the cookie", async () => {
    const { impl, calls } = fetchDouble([
      () => json(ME), () => new Response(null, { status: 204 }), () => envelope(401, "UNAUTHENTICATED"),
    ]);
    const seen = renderOidc({ fetchImpl: impl });
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedIn"));

    seen.value!.signOut();
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedOut"));
    await waitFor(() => expect(calls).toHaveLength(2));
    await waitFor(() => expect(seen.value?.sessionNotice).toBeNull());

    const logout = calls[1]!;
    expect(logout.url).toContain("/api/v1/auth/logout");
    expect(logout.init.method).toBe("POST");
    expect((logout.init.headers as Record<string, string>)[CSRF_HEADER]).toBe("fetch");
    expect(logout.init.credentials).toBe("same-origin");
    expect(logout.init.redirect).toBe("error");
    seen.unmount();
    const reloaded = renderOidc({ fetchImpl: impl });
    await waitFor(() => expect(reloaded.value?.status).toBe("signedOut"));
    expect(calls[2]?.url).toContain("/auth/me");
    expect(calls[2]?.init.credentials).toBe("same-origin");
  });

  it.each(["offline", "server error"])("warns when server sign-out is unconfirmed (%s)", async (failure) => {
    const navigate = vi.fn();
    const { impl, calls } = fetchDouble([
      () => json(ME),
      () => {
        if (failure === "offline") throw new Error("offline");
        return envelope(500, "INTERNAL_ERROR");
      },
      () => new Response(null, { status: 204 }),
      () => envelope(401, "UNAUTHENTICATED"),
    ]);
    const seen = renderOidc({ fetchImpl: impl });
    await waitFor(() => expect(seen.value?.status).toBe("signedIn"));

    seen.value!.signOut();
    await waitFor(() => expect(seen.value?.sessionNotice).toBe("logoutUnconfirmed"));
    seen.unmount();
    const reloaded = renderOidc({ fetchImpl: impl, navigate });
    expect(reloaded.value?.status).toBe("signedOut");
    expect(reloaded.value?.sessionNotice).toBe("logoutUnconfirmed");
    expect(calls).toHaveLength(2);
    reloaded.value!.startSignIn();
    expect(navigate).not.toHaveBeenCalled();

    reloaded.value!.signOut();
    await waitFor(() => expect(reloaded.value?.sessionNotice).toBeNull());
    expect(calls[2]?.url).toContain("/auth/logout");
    reloaded.unmount();
    const recovered = renderOidc({ fetchImpl: impl, navigate });
    await waitFor(() => expect(recovered.value?.status).toBe("signedOut"));
    expect(calls[3]?.url).toContain("/auth/me");
    recovered.value!.startSignIn();
    expect(navigate).toHaveBeenCalledWith(LOGIN_PATH);
  });

  it.each([204, 401])("allows explicit sign-in after HTTP %s when storage is blocked", async (status) => {
    const storage = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });
    try {
      const navigate = vi.fn();
      const { impl, calls } = fetchDouble([
        () => envelope(500, "INTERNAL_ERROR"),
        () => new Response(null, { status }),
        () => json(ME),
      ]);
      const fresh = renderOidc({ fetchImpl: impl, navigate });
      expect(fresh.value?.sessionNotice).toBe("logoutUnconfirmed");
      expect(calls).toHaveLength(0);
      fresh.value!.startSignIn();
      expect(navigate).not.toHaveBeenCalled();
      fresh.value!.signOut();
      await waitFor(() => expect(calls).toHaveLength(1));
      fresh.unmount();

      const reloaded = renderOidc({ fetchImpl: impl, navigate });
      expect(reloaded.value?.sessionNotice).toBe("logoutUnconfirmed");
      expect(calls).toHaveLength(1);
      reloaded.value!.signOut();
      await waitFor(() => expect(reloaded.value?.sessionNotice).toBeNull());
      reloaded.value!.startSignIn();
      expect(navigate).toHaveBeenCalledWith(`${LOGIN_PATH}?storage=fallback`);
      reloaded.unmount();

      const receipt = "a".repeat(43);
      window.history.replaceState(null, "", `/#oidc-return=${receipt}`);
      const unmatched = renderOidc({ fetchImpl: impl });
      expect(unmatched.value?.status).toBe("signedOut");
      expect(calls).toHaveLength(2);
      unmatched.unmount();

      document.cookie = `cbdc_oidc_return=${receipt}; Path=/`;
      const returned = renderOidc({ fetchImpl: impl });
      await waitFor(() => expect(returned.value?.status).toBe("signedIn"));
      expect(window.location.hash).toBe("");
      expect(document.cookie).not.toContain("cbdc_oidc_return");
      returned.unmount();
      expect(renderOidc({ fetchImpl: impl }).value?.status).toBe("signedOut");
      expect(calls).toHaveLength(3);
    } finally {
      storage.mockRestore();
      window.history.replaceState(null, "", "/");
      document.cookie = "cbdc_oidc_return=; Path=/; Max-Age=0";
    }
  });

  it("keeps no credential in sessionStorage at any point", async () => {
    const { impl } = fetchDouble([() => json(ME)]);
    renderOidc({ fetchImpl: impl });
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedIn"));
    expect(tokenStore.get()).toBeNull();
    expect(Object.entries(globalThis.sessionStorage)).toEqual([["cbdc.oidcLogoutPending", "0"]]);
  });
});

describe("oidc mode: the observation stream", () => {
  it("sends the cookie, no token, and follows no redirect", async () => {
    const { impl, calls } = fetchDouble([
      () => json(ME),
      () => new Response("", { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    ]);
    const seen = renderOidc({ fetchImpl: impl });
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedIn"));

    await seen.value!.openObservationStream(new AbortController().signal);
    const stream = calls[1]!;
    expect(stream.url).toContain("/api/rt/v1/observations/stream");
    expect((stream.init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(stream.init.credentials).toBe("same-origin");
    expect(stream.init.redirect).toBe("error");
    expect(stream.init.cache).toBe("no-store");
    expect((stream.init.headers as Record<string, string>)["Last-Event-ID"]).toBeUndefined();
  });

  it("ends the session when the stream answers 401 (R7)", async () => {
    const { impl } = fetchDouble([() => json(ME), () => envelope(401, "UNAUTHENTICATED")]);
    const seen = renderOidc({ fetchImpl: impl });
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedIn"));

    await seen.value!.openObservationStream(new AbortController().signal);
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("signedOut"));
  });
});
