import "server-only";
import { randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import type { RowDataPacket } from "mysql2/promise";
import { cookies } from "next/headers";
import { db } from "./db";
import { serverEnv } from "./env";

export const SESSION_COOKIE = "fo004_vendor";
const MAX_AGE_SECONDS = 8 * 60 * 60; // one working shift

export type VendorSession = { vendorId: number; username: string; sessionId: string };

export async function createSessionToken(s: VendorSession): Promise<string> {
  return new SignJWT({ username: s.username })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(s.vendorId))
    .setJti(s.sessionId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .setAudience("food004-vendor")
    .sign(serverEnv().sessionSecret);
}

export async function verifySessionToken(token: string | undefined): Promise<VendorSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, serverEnv().sessionSecret, { algorithms: ["HS256"], audience: "food004-vendor" });
    const id = Number(payload.sub);
    if (!Number.isSafeInteger(id) || id <= 0 || typeof payload.username !== "string") return null;
    if (typeof payload.jti !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(payload.jti)) return null;
    return { vendorId: id, username: payload.username, sessionId: payload.jti };
  } catch {
    return null;
  }
}

/** Start a server-side session for this login and hand the browser a signed cookie that names it. */
export async function startSession(v: { vendorId: number; username: string }): Promise<void> {
  const sessionId = randomBytes(32).toString("base64url");
  // Housekeeping on the rare successful login keeps both tables small.
  await db().execute("DELETE FROM vendor_session_004_tb WHERE expires_at < CURRENT_TIMESTAMP(3) - INTERVAL 1 DAY");
  await db().execute("DELETE FROM login_attempt_004_tb WHERE attempted_at < CURRENT_TIMESTAMP(3) - INTERVAL 31 DAY");
  await db().execute(
    "INSERT INTO vendor_session_004_tb (id, vendor_id, expires_at) VALUES (?, ?, CURRENT_TIMESTAMP(3) + INTERVAL ? SECOND)",
    [sessionId, String(v.vendorId), String(MAX_AGE_SECONDS)],
  );
  (await cookies()).set(SESSION_COOKIE, await createSessionToken({ ...v, sessionId }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

/** Logout: revoke this device's session on the server, then drop the cookie. */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const s = await verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  if (s) await db().execute("UPDATE vendor_session_004_tb SET revoked_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND revoked_at IS NULL", [s.sessionId]);
  jar.delete(SESSION_COOKIE);
}

/** Data-access-layer check used by every vendor API handler: valid signature AND a live server-side session. */
export async function getVendorSession(): Promise<VendorSession | null> {
  const s = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const [rows] = await db().execute<RowDataPacket[]>(
    `SELECT 1 FROM vendor_session_004_tb
      WHERE id = ? AND vendor_id = ? AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP(3)`,
    [s.sessionId, String(s.vendorId)],
  );
  return rows.length ? s : null;
}
