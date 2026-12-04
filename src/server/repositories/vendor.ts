import "server-only";
import bcrypt from "bcryptjs";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { db } from "../db";

/** Hard limit: the same username from the same IP, or one IP trying many usernames. */
export const MAX_FAILURES = 5;
/** Distributed guessing: the same username from many IPs. A device that logged in before is exempt. */
export const MAX_USER_FAILURES = 20;
export const LOCK_MINUTES = 15;
export const KNOWN_DEVICE_DAYS = 30;

// Burned when the username does not exist, so timing does not reveal valid usernames.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hash("no-such-user-placeholder", 12));

/**
 * Reserve a login attempt BEFORE checking the password. The attempt is stored as a failure first and
 * the lock counts every other attempt already stored, so a burst of parallel requests cannot all pass
 * the check: at most MAX_FAILURES of them ever reach the password comparison.
 * Locked requests are not kept (they never tested a password).
 */
export async function beginAttempt(username: string, ip: string): Promise<{ id: number; locked: boolean }> {
  const u = username.slice(0, 40);
  const a = ip.slice(0, 45);
  const [ins] = await db().execute<ResultSetHeader>(
    "INSERT INTO login_attempt_004_tb (username, ip, success) VALUES (?, ?, 0)",
    [u, a],
  );
  const id = ins.insertId;
  const recent = `success = 0 AND id <> ? AND attempted_at > CURRENT_TIMESTAMP(3) - INTERVAL ${LOCK_MINUTES} MINUTE`;
  const [[r]] = await db().execute<RowDataPacket[]>(
    `SELECT
       (SELECT COUNT(*) FROM login_attempt_004_tb WHERE username = ? AND ip = ? AND ${recent}) AS by_user_ip,
       (SELECT COUNT(*) FROM login_attempt_004_tb WHERE ip = ? AND ${recent}) AS by_ip,
       (SELECT COUNT(*) FROM login_attempt_004_tb WHERE username = ? AND ${recent}) AS by_user,
       (SELECT COUNT(*) FROM login_attempt_004_tb WHERE username = ? AND ip = ? AND success = 1
          AND attempted_at > CURRENT_TIMESTAMP(3) - INTERVAL ${KNOWN_DEVICE_DAYS} DAY) AS known`,
    [u, a, id, a, id, u, id, u, a],
  );
  const locked =
    Number(r.by_user_ip) >= MAX_FAILURES ||
    Number(r.by_ip) >= MAX_FAILURES ||
    (Number(r.by_user) >= MAX_USER_FAILURES && Number(r.known) === 0);
  if (locked) await db().execute("DELETE FROM login_attempt_004_tb WHERE id = ?", [id]);
  return { id, locked };
}

export async function markAttemptSucceeded(id: number): Promise<void> {
  await db().execute("UPDATE login_attempt_004_tb SET success = 1 WHERE id = ?", [id]);
}

export async function verifyVendor(username: string, password: string): Promise<{ id: number; username: string } | null> {
  const [rows] = await db().execute<RowDataPacket[]>("SELECT id, username, password_hash FROM vendor_004_tb WHERE username = ?", [username]);
  const v = rows[0];
  const ok = await bcrypt.compare(password, v?.password_hash ?? (await getDummyHash()));
  return v && ok ? { id: v.id, username: v.username } : null;
}
