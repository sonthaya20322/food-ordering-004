// Runtime proof: start the PRODUCTION build against the local test DB, run HTTP tests, always stop the server.
// Usage: node tests/http/run.mjs [--build] [-- <extra vitest args>]
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const PORT = process.env.HTTP_TEST_PORT ?? "3100";
const BASE = `http://127.0.0.1:${PORT}`;
const args = process.argv.slice(2);
const sep = args.indexOf("--");
const extra = sep >= 0 ? args.slice(sep + 1) : [];

if (existsSync(".env.test.local")) process.loadEnvFile(".env.test.local");
if (!/_test$/.test(process.env.DB_NAME ?? "")) throw new Error("HTTP tests must use a *_test database");
const env = { ...process.env, NODE_ENV: "production", PORT, DEMO_QUICK_LOGIN: "0" }; // presentation mode off: prove the default
const next = ["node_modules/next/dist/bin/next"];

function run(cmd, a, opts = {}) {
  const r = spawnSync(cmd, a, { stdio: "inherit", env, ...opts });
  return r.status ?? 1;
}

if (args.includes("--build") || !existsSync(".next/BUILD_ID")) {
  if (run(process.execPath, [...next, "build"]) !== 0) process.exit(1);
}

const server = spawn(process.execPath, [...next, "start", "-p", PORT, "-H", "127.0.0.1"], { env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));

function stop() {
  if (server.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" });
  else server.kill("SIGTERM");
}
process.on("exit", stop);

let code = 1;
try {
  const deadline = Date.now() + 60_000;
  let up = false;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${BASE}/api/menu`);
      if (r.ok) { up = true; break; }
    } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!up) throw new Error(`server did not start:\n${log.slice(-2000)}`);
  code = run(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--project", "http", ...extra], { env: { ...env, HTTP_BASE: BASE, NODE_ENV: "test" } });
} catch (e) {
  console.error(e);
} finally {
  stop();
  if (code !== 0 && log) console.error(`--- server log (tail) ---\n${log.slice(-3000)}`);
}
process.exit(code);
