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
const passes = [
  { files: all.filter((f) => !isIntegration(f)), args: [] },
  { files: all.filter(isIntegration), args: ["--test-concurrency=1"] },
];

let status = 0;
for (const pass of passes) {
  if (pass.files.length === 0) continue;
  const result = spawnSync(process.execPath, ["--import", "tsx", "--test", ...pass.args, ...pass.files], {
    stdio: "inherit",
  });
  status = status || (result.status ?? 1);
}
process.exit(status);
