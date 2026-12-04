import "server-only";
import bcrypt from "bcryptjs";
import type { RowDataPacket } from "mysql2/promise";
import { db } from "../db";

export const MAX_FAILURES = 5;
export const LOCK_MINUTES = 15;

// Burned when the username does not exist, so timing does not reveal valid usernames.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hash("no-such-user-placeholder", 12));

export async function isLockedOut(username: string, ip: string): Promise<boolean> {
  const [[r]] = await db().execute<RowDataPacket[]>(
    `SELECT
       (SELECT COUNT(*) FROM login_attempt_004_tb WHERE username = ? AND success = 0
          AND attempted_at > CURRENT_TIMESTAMP(3) - INTERVAL ${LOCK_MINUTES} MINUTE) AS by_user,
       (SELECT COUNT(*) FROM login_attempt_004_tb WHERE ip = ? AND success = 0
          AND attempted_at > CURRENT_TIMESTAMP(3) - INTERVAL ${LOCK_MINUTES} MINUTE) AS by_ip`,
    [username, ip],
  );
  return Number(r.by_user) >= MAX_FAILURES || Number(r.by_ip) >= MAX_FAILURES;
}

export async function verifyVendor(username: string, password: string): Promise<{ id: number; username: string } | null> {
  const [rows] = await db().execute<RowDataPacket[]>("SELECT id, username, password_hash FROM vendor_004_tb WHERE username = ?", [username]);
  const v = rows[0];
  const ok = await bcrypt.compare(password, v?.password_hash ?? (await getDummyHash()));
  return v && ok ? { id: v.id, username: v.username } : null;
}

export async function recordAttempt(username: string, ip: string, success: boolean): Promise<void> {
  await db().execute("INSERT INTO login_attempt_004_tb (username, ip, success) VALUES (?, ?, ?)", [username.slice(0, 40), ip.slice(0, 45), success ? 1 : 0]);
}
