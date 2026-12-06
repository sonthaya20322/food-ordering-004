import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// E2E runs the production build against the local TEST database only.
if (existsSync(".env.test.local")) process.loadEnvFile(".env.test.local");
if (!/_test$/.test(process.env.DB_NAME ?? "")) throw new Error("E2E must use a *_test database");

const PORT = 3300;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1, // one shared test DB: no parallel writers
  retries: 0,
  reporter: [["line"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
  },
  projects: [
    { name: "desktop-chrome", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `node node_modules/next/dist/bin/next start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/api/menu`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { ...(process.env as Record<string, string>), NODE_ENV: "production", DEMO_QUICK_LOGIN: "1" }, // presentation mode on for its e2e
  },
});
