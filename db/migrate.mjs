// Run db/migrate.sql against the database named in env (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME).
// Usage: npm run db:migrate            (uses .env.local)
//        node --env-file=.env.remote.local db/migrate.mjs
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";
import { dbConfigFromEnv } from "./env.mjs";

const sql = await readFile(new URL("./migrate.sql", import.meta.url), "utf8");
const statements = sql
  .split(/;\s*$/m)
  .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
  .filter(Boolean);

for (const s of statements) {
  const table = /CREATE TABLE IF NOT EXISTS (\w+)/.exec(s)?.[1];
  if (!table || !/_004_tb$/.test(table)) {
    throw new Error(`Refusing statement that is not CREATE TABLE IF NOT EXISTS *_004_tb: ${s.slice(0, 60)}`);
  }
}

const conn = await mysql.createConnection({ ...dbConfigFromEnv(), multipleStatements: false });
try {
  for (const s of statements) await conn.query(s);
  const [rows] = await conn.query(
    "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name LIKE '%\\_004\\_tb' ORDER BY 1",
  );
  console.log(`OK - migrated ${statements.length} statements; tables: ${rows.map((r) => r.t ?? r.TABLE_NAME).join(", ")}`);
} finally {
  await conn.end();
}
