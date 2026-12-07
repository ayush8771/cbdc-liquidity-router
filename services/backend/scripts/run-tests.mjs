// Runs every test/**/*.test.ts file with Node's built-in test runner.
// Node 20's `--test` doesn't expand globs and Windows cmd doesn't either,
// so the file list is built here to behave the same on every platform.
//
// test/integration/ runs in a second, serial pass: those files share one
// PostgreSQL database and truncate each other's tables when run in parallel.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";

const testDir = path.resolve("test");
const all = readdirSync(testDir, { recursive: true })
  .map(String)
  .filter((file) => file.endsWith(".test.ts"))
  .sort()
  .map((file) => path.join(testDir, file));

if (all.length === 0) {
  console.error("No test files found under test/");
  process.exit(1);
}

const isIntegration = (file) => path.relative(testDir, file).split(path.sep)[0] === "integration";
const unit = all.filter((f) => !isIntegration(f));
const integration = all.filter(isIntegration);

const run = (args) =>
  spawnSync(process.execPath, ["--import", "tsx", "--test", ...args], { stdio: "inherit" }).status ?? 1;

let status = 0;
if (unit.length > 0) status = status || run(unit);

// Each integration file runs in its OWN process. The files share one database and
// clean per test, but Prisma connection/engine state leaks across suites within a
// single process: run together, observed-storage's suite left provenance-isolation's
// conflict assertion seeing a stale "stored" result. They passed in isolation. Node 20
// has no --test-isolation, so isolate by spawning per file; still serial (one database),
// and --test-concurrency=1 keeps a file's own tests serial.
for (const file of integration) {
  status = status || run(["--test-concurrency=1", file]);
}
process.exit(status);
