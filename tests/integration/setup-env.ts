import { existsSync } from "node:fs";

// Integration tests run against the local test database only (never the shared remote DB).
if (existsSync(".env.test.local")) process.loadEnvFile(".env.test.local");
if (!/_test$/.test(process.env.DB_NAME ?? "")) throw new Error("Refusing to run integration tests: DB_NAME must end with _test");
