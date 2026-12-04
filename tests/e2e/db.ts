import mysql, { type RowDataPacket } from "mysql2/promise";

/** Direct access to the TEST database for arranging state and asserting side effects. */
export async function withDb<T>(fn: (c: mysql.Connection) => Promise<T>): Promise<T> {
  if (!/_test$/.test(process.env.DB_NAME ?? "")) throw new Error("E2E DB helper refuses non-test database");
  const c = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

export const setAvailable = (slug: string, on: boolean) =>
  withDb((c) => c.query("UPDATE food_004_tb SET is_available = ? WHERE slug = ?", [on ? 1 : 0, slug]));

export const countOrdersNamed = (name: string) =>
  withDb(async (c) => {
    const [[r]] = await c.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM order_004_tb WHERE customer_name = ?", [name]);
    return Number(r.n);
  });

export async function resetAll() {
  await withDb(async (c) => {
    await c.query("DELETE FROM order_004_tb");
    await c.query("DELETE FROM order_counter_004_tb");
    await c.query("DELETE FROM login_attempt_004_tb");
    await c.query("UPDATE food_004_tb SET is_available = 1");
  });
}
