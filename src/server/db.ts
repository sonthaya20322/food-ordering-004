import "server-only";
import mysql, { type Pool, type PoolConnection } from "mysql2/promise";
import { serverEnv } from "./env";

// One small pool per server instance, reused across requests.
// The shared hosting account allows only 500 new connections per hour for the whole class,
// so connections are kept alive and reused instead of opened per request.
const g = globalThis as unknown as { __food004Pool?: Pool };

export function db(): Pool {
  if (g.__food004Pool) return g.__food004Pool;
  const { db: c } = serverEnv();
  const pool = mysql.createPool({
    host: c.host,
    port: c.port,
    user: c.user,
    password: c.password,
    database: c.database,
    charset: "utf8mb4",
    timezone: "Z",
    connectionLimit: c.poolLimit,
    maxIdle: c.poolLimit,
    idleTimeout: 240_000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 30_000,
    connectTimeout: 10_000,
    waitForConnections: true,
    queueLimit: 50,
    dateStrings: false,
    decimalNumbers: true,
  });
  // Store and compare all timestamps in UTC regardless of the server's SYSTEM time zone.
  pool.pool.on("connection", (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
  g.__food004Pool = pool;
  return pool;
}

export async function withTransaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export function isDuplicateKey(e: unknown, key?: string): boolean {
  const err = e as { code?: string; message?: string };
  return err?.code === "ER_DUP_ENTRY" && (!key || (err.message ?? "").includes(key));
}

/** Close the pool (tests / scripts). */
export async function closeDb(): Promise<void> {
  if (g.__food004Pool) {
    await g.__food004Pool.end();
    g.__food004Pool = undefined;
  }
}
