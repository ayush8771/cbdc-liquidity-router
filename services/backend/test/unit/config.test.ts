import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, it } from "node:test";
import { ConfigError, DEFAULTS, isLoopbackHost, loadConfig, resolveDevTokensFile } from "../../src/config/config.js";
import { makeTempDir, validTokenFile } from "../helpers/devTokens.js";

const DB_PASSWORD = "s3cret-db-password";
const tmp = makeTempDir();
const tokenFile = validTokenFile();
const tokenPath = tmp.write("dev-tokens.json", tokenFile);
after(() => tmp.cleanup());

function validEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    AUTH_MODE: "dev",
    // D-28: dev auth needs this explicit opt-in.
    ALLOW_DEV_AUTH: "true",
    DATABASE_URL: `postgresql://cbdc:${DB_PASSWORD}@localhost:5432/cbdc`,
    DEV_TOKENS_FILE: tokenPath,
    ...overrides,
  };
}

function problemsFor(env: NodeJS.ProcessEnv, cwd?: string): readonly string[] {
  try {
    loadConfig(env, { cwd });
  } catch (error) {
    assert.ok(error instanceof ConfigError, `expected ConfigError, got ${String(error)}`);
    return error.problems;
  }
  assert.fail("expected loadConfig to throw ConfigError");
}

describe("loadConfig: valid configurations", () => {
  it("applies the documented defaults (API contract §8)", () => {
    const config = loadConfig(validEnv());
    assert.equal(config.inference.url, DEFAULTS.inferenceUrl);
    assert.equal(config.inference.url, "http://inference:8000");
    assert.equal(config.inference.mode, "live");
    assert.equal(config.inference.timeoutMs, 15000);
    assert.equal(config.auth.mode, "dev");
    assert.equal(config.auth.devTokensFile, tokenPath);
    assert.equal(config.auth.users.length, 2);
    assert.equal(config.databaseUrl, validEnv().DATABASE_URL);
  });

  it("accepts every variable overridden", () => {
    const config = loadConfig(
      validEnv({
        INFERENCE_URL: "http://127.0.0.1:8000/",
        INFERENCE_MODE: "mock",
        INFERENCE_TIMEOUT_MS: "20000",
        DATABASE_URL: "postgres://localhost/cbdc",
      }),
    );
    assert.equal(config.inference.url, "http://127.0.0.1:8000", "trailing slash removed");
    assert.equal(config.inference.mode, "mock");
    assert.equal(config.inference.timeoutMs, 20000);
    assert.equal(config.databaseUrl, "postgres://localhost/cbdc");
  });

  for (const nodeEnv of [undefined, "", "development", "test"]) {
    it(`allows NODE_ENV=${JSON.stringify(nodeEnv)}`, () => {
      assert.doesNotThrow(() => loadConfig(validEnv({ NODE_ENV: nodeEnv })));
    });
  }

  it("treats blank optional values as unset and trims whitespace", () => {
    const config = loadConfig(validEnv({ INFERENCE_MODE: "  ", INFERENCE_TIMEOUT_MS: "", AUTH_MODE: " dev " }));
    assert.equal(config.inference.mode, "live");
    assert.equal(config.inference.timeoutMs, 15000);
  });

  it("resolves a relative DEV_TOKENS_FILE against cwd, defaulting to ./dev-tokens.json", () => {
    const env = validEnv({ DEV_TOKENS_FILE: undefined });
    assert.equal(loadConfig(env, { cwd: tmp.dir }).auth.devTokensFile, path.join(tmp.dir, "dev-tokens.json"));
  });

  it("resolveDevTokensFile follows the same rules as loadConfig", () => {
    assert.equal(resolveDevTokensFile({}, tmp.dir), path.join(tmp.dir, "dev-tokens.json"));
    assert.equal(resolveDevTokensFile({ DEV_TOKENS_FILE: "  " }, tmp.dir), path.join(tmp.dir, "dev-tokens.json"));
    assert.equal(resolveDevTokensFile({ DEV_TOKENS_FILE: " sub/t.json " }, tmp.dir), path.join(tmp.dir, "sub", "t.json"));
    assert.equal(resolveDevTokensFile({ DEV_TOKENS_FILE: tokenPath }, tmp.dir), tokenPath);
  });

  it("returns a frozen object", () => {
    const config = loadConfig(validEnv());
    assert.ok(Object.isFrozen(config));
    assert.ok(Object.isFrozen(config.inference));
    assert.ok(Object.isFrozen(config.auth.users));
    assert.ok(Object.isFrozen(config.auth.users[0]));
  });
});

describe("loadConfig: development-only auth restrictions", () => {
  for (const nodeEnv of ["production", "Production", " production "]) {
    it(`rejects NODE_ENV=${JSON.stringify(nodeEnv)} with AUTH_MODE=dev`, () => {
      assert.deepEqual(problemsFor(validEnv({ NODE_ENV: nodeEnv })), [
        "NODE_ENV=production is not allowed with AUTH_MODE=dev: development authentication is not secure (arch §8.1)",
      ]);
    });
  }

  // D-28: the Phase 3 pilot is oidc-only, so dev auth needs an explicit opt-in.
  for (const allow of [undefined, "", "   ", "false", "1", "yes"]) {
    it(`refuses AUTH_MODE=dev with ALLOW_DEV_AUTH=${JSON.stringify(allow)}`, () => {
      const expected =
        "AUTH_MODE=dev needs ALLOW_DEV_AUTH=true: development authentication is refused unless the " +
        "operator opts in, and the Phase 3 pilot is oidc-only (D-28)";
      assert.deepEqual(problemsFor(validEnv({ ALLOW_DEV_AUTH: allow })), [expected]);
    });
  }

  for (const allow of ["true", "TRUE", " true "]) {
    it(`accepts AUTH_MODE=dev with ALLOW_DEV_AUTH=${JSON.stringify(allow)}`, () => {
      assert.equal(loadConfig(validEnv({ ALLOW_DEV_AUTH: allow })).auth.mode, "dev");
    });
  }

  it("ignores ALLOW_DEV_AUTH under AUTH_MODE=oidc", () => {
    // oidc is refused for its own missing settings, never for this opt-in.
    const problems = problemsFor(validEnv({ AUTH_MODE: "oidc", ALLOW_DEV_AUTH: undefined }));
    assert.ok(!problems.some((p) => p.includes("ALLOW_DEV_AUTH")), problems.join("; "));
  });

  for (const authMode of [undefined, "", "   "]) {
    it(`rejects a missing AUTH_MODE (${JSON.stringify(authMode)})`, () => {
      assert.deepEqual(problemsFor(validEnv({ AUTH_MODE: authMode })), [
        'AUTH_MODE is required and must be "dev" or "oidc"',
      ]);
    });
  }

  for (const authMode of ["prod", "DEV", "OIDC", "none"]) {
    it(`rejects AUTH_MODE=${authMode}`, () => {
      assert.deepEqual(problemsFor(validEnv({ AUTH_MODE: authMode })), [
        'AUTH_MODE must be "dev" or "oidc" (contract v0.5 §1)',
      ]);
    });
  }

  it("rejects a missing token file", () => {
    const missing = path.join(tmp.dir, "missing.json");
    assert.deepEqual(problemsFor(validEnv({ DEV_TOKENS_FILE: missing })), [
      `DEV_TOKENS_FILE: token file not found: ${missing}`,
    ]);
  });

  it("rejects an empty token file", () => {
    const empty = tmp.write("empty.json", "");
    assert.deepEqual(problemsFor(validEnv({ DEV_TOKENS_FILE: empty })), ["DEV_TOKENS_FILE: token file is empty"]);
  });

  it("rejects a token file with a malformed hash", () => {
    const file = validTokenFile();
    file.users[1]!.tokenSha256 = "not-a-hash";
    const bad = tmp.write("bad-hash.json", file);
    assert.deepEqual(problemsFor(validEnv({ DEV_TOKENS_FILE: bad })), [
      "DEV_TOKENS_FILE: users[1].tokenSha256 must be a SHA-256 hash: 64 hexadecimal characters",
    ]);
  });

  it("rejects the committed example file, whose hashes are placeholders", () => {
    const example = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../dev-tokens.example.json");
    const problems = problemsFor(validEnv({ DEV_TOKENS_FILE: example }));
    assert.equal(problems.length, 2);
    assert.ok(problems.every((p) => p.includes("tokenSha256 must be a SHA-256 hash")));
  });
});

describe("loadConfig: other variables", () => {
  for (const value of [undefined, "", "  "]) {
    it(`treats DATABASE_URL as optional (${JSON.stringify(value)})`, () => {
      assert.equal(loadConfig(validEnv({ DATABASE_URL: value })).databaseUrl, undefined);
    });
  }

  for (const value of ["not a url", "mysql://u:p@localhost/db", "http://localhost:5432", "postgresql://"]) {
    it(`rejects DATABASE_URL ${JSON.stringify(value)}`, () => {
      assert.deepEqual(problemsFor(validEnv({ DATABASE_URL: value })), [
        "DATABASE_URL must be a postgresql:// or postgres:// URL with a host",
      ]);
    });
  }

  for (const value of ["not a url", "ftp://inference:8000", "inference:8000"]) {
    it(`rejects INFERENCE_URL ${JSON.stringify(value)}`, () => {
      assert.deepEqual(problemsFor(validEnv({ INFERENCE_URL: value })), [
        "INFERENCE_URL must be a valid http:// or https:// URL",
      ]);
    });
  }

  it("rejects INFERENCE_URL with credentials", () => {
    assert.deepEqual(problemsFor(validEnv({ INFERENCE_URL: "http://user:pw@inference:8000" })), [
      "INFERENCE_URL must not contain credentials; the inference service has no auth",
    ]);
  });

  it("rejects INFERENCE_URL with a query string", () => {
    assert.deepEqual(problemsFor(validEnv({ INFERENCE_URL: "http://inference:8000/?x=1" })), [
      "INFERENCE_URL must be a base URL without a query string or fragment",
    ]);
  });

  for (const value of ["fake", "LIVE", "Mock"]) {
    it(`rejects INFERENCE_MODE=${value}`, () => {
      assert.deepEqual(problemsFor(validEnv({ INFERENCE_MODE: value })), ['INFERENCE_MODE must be "live" or "mock"']);
    });
  }

  for (const value of ["abc", "0", "-5", "1.5", "1e4", "15000ms", "99999999999999999999"]) {
    it(`rejects INFERENCE_TIMEOUT_MS=${value}`, () => {
      assert.deepEqual(problemsFor(validEnv({ INFERENCE_TIMEOUT_MS: value })), [
        "INFERENCE_TIMEOUT_MS must be a positive whole number of milliseconds",
      ]);
    });
  }
});

describe("loadConfig: BIND_HOST", () => {
  for (const value of [undefined, "", "   "]) {
    it(`defaults to loopback 127.0.0.1 when BIND_HOST is ${JSON.stringify(value)}`, () => {
      assert.equal(loadConfig(validEnv({ BIND_HOST: value })).bindHost, "127.0.0.1");
      assert.equal(DEFAULTS.bindHost, "127.0.0.1");
    });
  }

  for (const value of ["0.0.0.0", "127.0.0.1", "::", "::1", "localhost", "172.18.0.5"]) {
    it(`accepts BIND_HOST=${value}`, () => {
      assert.equal(loadConfig(validEnv({ BIND_HOST: value })).bindHost, value);
    });
  }

  it("trims whitespace", () => {
    assert.equal(loadConfig(validEnv({ BIND_HOST: " 0.0.0.0 " })).bindHost, "0.0.0.0");
  });

  for (const value of ["example.com", "0.0.0.0:4000", "http://0.0.0.0", "256.0.0.1", "[::1]", "*"]) {
    it(`rejects BIND_HOST=${JSON.stringify(value)}`, () => {
      assert.deepEqual(problemsFor(validEnv({ BIND_HOST: value })), [
        'BIND_HOST must be an IPv4 or IPv6 address or "localhost"',
      ]);
    });
  }

  it("is reported together with other problems", () => {
    const problems = problemsFor(validEnv({ BIND_HOST: "nope", INFERENCE_MODE: "fake" }));
    assert.equal(problems.length, 2);
  });
});

describe("isLoopbackHost", () => {
  for (const host of ["127.0.0.1", "127.1.2.3", "::1", "localhost"]) {
    it(`treats ${host} as loopback`, () => assert.equal(isLoopbackHost(host), true));
  }
  for (const host of ["0.0.0.0", "::", "172.18.0.5", "192.168.1.10"]) {
    it(`treats ${host} as not loopback`, () => assert.equal(isLoopbackHost(host), false));
  }
});

describe("loadConfig: error reporting", () => {
  it("reports every problem at once", () => {
    const problems = problemsFor({
      NODE_ENV: "production",
      AUTH_MODE: "prod",
      INFERENCE_MODE: "fake",
      INFERENCE_TIMEOUT_MS: "0",
      DATABASE_URL: "mysql://localhost/cbdc",
      DEV_TOKENS_FILE: path.join(tmp.dir, "missing.json"),
    });
    assert.equal(problems.length, 6);
  });

  it("formats the error message as a list", () => {
    try {
      loadConfig(validEnv({ AUTH_MODE: "prod" }));
      assert.fail("expected ConfigError");
    } catch (error) {
      assert.ok(error instanceof ConfigError);
      assert.equal(
        error.message,
        'Invalid backend configuration:\n  - AUTH_MODE must be "dev" or "oidc" (contract v0.5 §1)',
      );
    }
  });

  it("never includes the database URL, its password or token hashes in messages", () => {
    const badDbUrl = `mysql://cbdc:${DB_PASSWORD}@localhost/cbdc`;
    const file = validTokenFile();
    file.users[1] = { ...file.users[0] };
    const dupes = tmp.write("dupes.json", file);
    const env = validEnv({ NODE_ENV: "production", DATABASE_URL: badDbUrl, DEV_TOKENS_FILE: dupes });
    let message = "";
    try {
      loadConfig(env);
    } catch (error) {
      assert.ok(error instanceof ConfigError);
      message = `${error.message}\n${error.problems.join("\n")}`;
    }
    assert.ok(message.length > 0);
    assert.ok(!message.includes(DB_PASSWORD));
    assert.ok(!message.includes(badDbUrl));
    assert.ok(!message.includes(file.users[0]!.tokenSha256 as string));
  });
});

// Phase 3.5-S2 (docs/PHASE3_35S2_AUTHORIZATION.md §4 change 4): the
// context-claims endpoint is off by default, so a D-24 default run registers
// no such route.
describe("loadConfig: CONTEXT_CLAIMS (Phase 3.5-S2)", () => {
  it("is off when the variable is absent, which is the D-24 default", () => {
    assert.equal(loadConfig(validEnv()).contextClaims, false);
  });

  it('is off for "off" and on only for "on"', () => {
    assert.equal(loadConfig(validEnv({ CONTEXT_CLAIMS: "off" })).contextClaims, false);
    assert.equal(loadConfig(validEnv({ CONTEXT_CLAIMS: "on" })).contextClaims, true);
  });

  it("treats a blank value as absent, as every other setting does", () => {
    assert.equal(loadConfig(validEnv({ CONTEXT_CLAIMS: "  " })).contextClaims, false);
  });

  it("refuses any other value rather than guessing", () => {
    for (const value of ["true", "1", "yes", "ON"]) {
      assert.ok(
        problemsFor(validEnv({ CONTEXT_CLAIMS: value })).some((p) => p.includes("CONTEXT_CLAIMS")),
        value,
      );
    }
  });

  it("on requires DATABASE_URL, because the claim is stored", () => {
    const problems = problemsFor(validEnv({ CONTEXT_CLAIMS: "on", DATABASE_URL: undefined }));
    assert.ok(problems.some((p) => p.includes("CONTEXT_CLAIMS=on requires DATABASE_URL")));
  });
});

describe("loadConfig: OBSERVABILITY (Phase 3.7-S, S1)", () => {
  it("is off when the variable is absent, which is the D-24 default", () => {
    assert.equal(loadConfig(validEnv()).observability, undefined);
  });

  it('is off for "off" and on only for "on", with the default port', () => {
    assert.equal(loadConfig(validEnv({ OBSERVABILITY: "off" })).observability, undefined);
    assert.deepEqual(loadConfig(validEnv({ OBSERVABILITY: "on" })).observability, { port: 9464, token: undefined });
  });

  it("takes a port, and refuses one that is not a port", () => {
    assert.deepEqual(loadConfig(validEnv({ OBSERVABILITY: "on", OBSERVABILITY_PORT: "19464" })).observability, {
      port: 19464,
      token: undefined,
    });
    for (const value of ["0", "65536", "-1", "9464.5", "abc"]) {
      assert.ok(problemsFor(validEnv({ OBSERVABILITY_PORT: value })).some((p) => p.includes("OBSERVABILITY_PORT")), value);
    }
  });

  it("refuses any other value rather than guessing", () => {
    for (const value of ["true", "1", "yes", "ON"]) {
      assert.ok(problemsFor(validEnv({ OBSERVABILITY: value })).some((p) => p.includes("OBSERVABILITY")), value);
    }
  });

  it("needs no database, no feed and no stream: it only reads counters", () => {
    const config = loadConfig(validEnv({ OBSERVABILITY: "on", DATABASE_URL: undefined, OBSERVATIONS_URL: undefined }));
    assert.deepEqual(config.observability, { port: 9464, token: undefined });
    assert.equal(config.observations, undefined);
  });

  // Phase 3.7-L S6 (P-4): the surface's bearer token. Absent is the D-24 state.
  it("the metrics token is absent by default, and a short one is refused rather than accepted", () => {
    const token = "k".repeat(32);
    assert.deepEqual(loadConfig(validEnv({ OBSERVABILITY: "on", OBSERVABILITY_TOKEN: token })).observability, {
      port: 9464,
      token,
    });
    assert.ok(
      problemsFor(validEnv({ OBSERVABILITY: "on", OBSERVABILITY_TOKEN: "short" })).some((p) =>
        p.includes("OBSERVABILITY_TOKEN"),
      ),
    );
  });
});

describe("the Phase 3 flags accept the Compose secret-file form of DATABASE_URL (AD10-D9)", () => {
  // Found by the Phase 3.7-S S5 run: the OIDC pilot stack blanks DATABASE_URL and passes
  // DATABASE_URL_FILE, so no credential reaches `docker inspect`. The three flags below checked
  // the RAW variable, so each of them refused to start on exactly the stack that holds the
  // secret properly — the backend exited 1 with "REVIEW_QUEUE=on requires DATABASE_URL". They
  // now check the RESOLVED value. This only widens what is accepted; a flag with no database in
  // either form is still refused, which the second test asserts.
  // One trailing newline, as a written secret file always has: readSecret strips it.
  const secretFile = (): string => makeTempDir().write("database_url", "postgresql://cbdc:pw@postgres:5432/cbdc\n");

  for (const flag of ["OBSERVATIONS_HANDOFF", "CONTEXT_CLAIMS", "REVIEW_QUEUE"] as const) {
    it(`${flag}=on starts with DATABASE_URL_FILE and no inline DATABASE_URL`, () => {
      const env = validEnv({
        [flag]: "on",
        DATABASE_URL: "",
        DATABASE_URL_FILE: secretFile(),
        ...(flag === "OBSERVATIONS_HANDOFF" ? { OBSERVATIONS_URL: "http://ingestion:8300" } : {}),
      });
      // loadConfig throws on any problem, so reaching the assertions IS the check that the
      // flag no longer refuses this form.
      const config = loadConfig(env);
      assert.equal(config.databaseUrl, "postgresql://cbdc:pw@postgres:5432/cbdc");
      const effect = { OBSERVATIONS_HANDOFF: config.observations?.handoff, CONTEXT_CLAIMS: config.contextClaims, REVIEW_QUEUE: config.reviewQueue };
      assert.equal(effect[flag], true, `${flag} is not on`);
    });

    it(`${flag} is off when absent, which is the D-24 state`, () => {
      const env = validEnv({});
      delete (env as Record<string, unknown>)[flag];
      const config = loadConfig(env);
      const effect = {
        OBSERVATIONS_HANDOFF: config.observations?.handoff ?? false,
        CONTEXT_CLAIMS: config.contextClaims,
        REVIEW_QUEUE: config.reviewQueue,
      };
      assert.equal(effect[flag], false, `${flag} is not off by default`);
    });

    it(`${flag}=on is still refused with no database in either form`, () => {
      const problems = problemsFor(
        validEnv({ [flag]: "on", DATABASE_URL: undefined, OBSERVATIONS_URL: "http://ingestion:8300" }),
      );
      assert.ok(problems.some((p) => p.includes(`${flag}=on requires DATABASE_URL`)), problems.join("; "));
    });
  }

  // Phase 3.4-L S1 (authorization §5, criterion 8). OBSERVED_INGEST is its own
  // case because it needs TWO things, not one: a database and the observed
  // reader's connection. Without the reader an observed event cannot be
  // classified and the writer fails closed, so accepting the flag alone would
  // store nothing and report a conflict instead.
  it("OBSERVED_INGEST is off when absent, which is the D-24 state", () => {
    const env = validEnv({});
    delete (env as Record<string, unknown>).OBSERVED_INGEST;
    assert.equal(loadConfig(env).observedIngest, false);
  });

  it("OBSERVED_INGEST is off when explicitly off", () => {
    assert.equal(loadConfig(validEnv({ OBSERVED_INGEST: "off" })).observedIngest, false);
  });

  it("OBSERVED_INGEST rejects any value but on and off", () => {
    const problems = problemsFor(validEnv({ OBSERVED_INGEST: "true" }));
    assert.ok(problems.some((p) => p.includes('OBSERVED_INGEST must be "on" or "off"')), problems.join("; "));
  });

  it("OBSERVED_INGEST=on is refused without the observed reader's connection", () => {
    const problems = problemsFor(
      validEnv({ OBSERVED_INGEST: "on", DATABASE_URL: "postgresql://cbdc:pw@postgres:5432/cbdc" }),
    );
    assert.ok(
      problems.some((p) => p.includes("OBSERVED_INGEST=on requires OBSERVED_READER_DATABASE_URL")),
      problems.join("; "),
    );
  });

  it("OBSERVED_INGEST=on is refused with no database at all", () => {
    const problems = problemsFor(validEnv({ OBSERVED_INGEST: "on", DATABASE_URL: undefined }));
    assert.ok(
      problems.some((p) => p.includes("OBSERVED_INGEST=on requires DATABASE_URL")),
      problems.join("; "),
    );
  });

  it("OBSERVED_INGEST=on starts with both connections", () => {
    const config = loadConfig(
      validEnv({
        OBSERVED_INGEST: "on",
        DATABASE_URL: "postgresql://cbdc:pw@postgres:5432/cbdc",
        OBSERVED_READER_DATABASE_URL: "postgresql://cbdc_obs_reader_observed:pw@postgres:5432/cbdc",
      }),
    );
    assert.equal(config.observedIngest, true);
    assert.equal(config.observedReaderUrl, "postgresql://cbdc_obs_reader_observed:pw@postgres:5432/cbdc");
  });

  // Phase 3.5-L: displaying that family. It needs the observed reader (no
  // display may read it on `cbdc_app`'s connection, AD11-D5) and an
  // observation service to display on. It does NOT need OBSERVED_INGEST:
  // reading rows already stored is not admitting new ones.
  it("OBSERVED_DASHBOARD is off when absent or off, which is the D-24 state", () => {
    const env = validEnv({});
    delete (env as Record<string, unknown>).OBSERVED_DASHBOARD;
    assert.equal(loadConfig(env).observedDashboard, false);
    assert.equal(loadConfig(validEnv({ OBSERVED_DASHBOARD: "off" })).observedDashboard, false);
  });

  it("OBSERVED_DASHBOARD rejects any value but on and off", () => {
    const problems = problemsFor(validEnv({ OBSERVED_DASHBOARD: "true" }));
    assert.ok(problems.some((p) => p.includes('OBSERVED_DASHBOARD must be "on" or "off"')), problems.join("; "));
  });

  it("OBSERVED_DASHBOARD=on is refused without the observed reader or without the stream", () => {
    const noReader = problemsFor(
      validEnv({ OBSERVED_DASHBOARD: "on", OBSERVATIONS_URL: "http://ingestion:8300" }),
    );
    assert.ok(
      noReader.some((p) => p.includes("OBSERVED_DASHBOARD=on requires OBSERVED_READER_DATABASE_URL")),
      noReader.join("; "),
    );
    const noStream = problemsFor(
      validEnv({
        OBSERVED_DASHBOARD: "on",
        DATABASE_URL: "postgresql://cbdc:pw@postgres:5432/cbdc",
        OBSERVED_READER_DATABASE_URL: "postgresql://cbdc_obs_reader_observed:pw@postgres:5432/cbdc",
        OBSERVATIONS_URL: undefined,
      }),
    );
    assert.ok(
      noStream.some((p) => p.includes("OBSERVED_DASHBOARD=on requires OBSERVATIONS_URL")),
      noStream.join("; "),
    );
  });

  it("OBSERVED_DASHBOARD=on starts with the reader and the stream", () => {
    const config = loadConfig(
      validEnv({
        OBSERVED_DASHBOARD: "on",
        DATABASE_URL: "postgresql://cbdc:pw@postgres:5432/cbdc",
        OBSERVED_READER_DATABASE_URL: "postgresql://cbdc_obs_reader_observed:pw@postgres:5432/cbdc",
        OBSERVATIONS_URL: "http://ingestion:8300",
      }),
    );
    assert.equal(config.observedDashboard, true);
    assert.equal(config.observedIngest, false, "reading the stored family does not admit new events");
  });
});
