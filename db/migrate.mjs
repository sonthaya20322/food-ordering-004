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

// Columns added after a table first shipped: CREATE TABLE IF NOT EXISTS leaves existing tables
// alone, so add each one only where it is missing. Runs any number of times.
const ADDED_COLUMNS = [
  {
    table: "order_004_tb",
    column: "order_type",
    ddl: "ALTER TABLE order_004_tb ADD COLUMN order_type ENUM('DineIn','Takeaway') NOT NULL DEFAULT 'DineIn' AFTER status",
  },
];
for (const c of ADDED_COLUMNS) {
  if (!/_004_tb$/.test(c.table) || !c.ddl.startsWith(`ALTER TABLE ${c.table} ADD COLUMN ${c.column} `)) {
    throw new Error(`Refusing column change outside *_004_tb: ${c.ddl.slice(0, 60)}`);
  }
}

const conn = await mysql.createConnection({ ...dbConfigFromEnv(), multipleStatements: false });
try {
  for (const s of statements) await conn.query(s);
  for (const c of ADDED_COLUMNS) {
    const [have] = await conn.query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
      [c.table, c.column],
    );
    if (have.length === 0) {
      await conn.query(c.ddl);
      console.log(`added ${c.table}.${c.column}`);
    }
  }
  const [rows] = await conn.query(
    "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name LIKE '%\\_004\\_tb' ORDER BY 1",
  );
  console.log(`OK - migrated ${statements.length} statements; tables: ${rows.map((r) => r.t ?? r.TABLE_NAME).join(", ")}`);
} finally {
  await conn.end();
}
