import "server-only";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { serverEnv } from "./env";

export const SESSION_COOKIE = "fo004_vendor";
const MAX_AGE_SECONDS = 8 * 60 * 60; // one working shift

export type VendorSession = { vendorId: number; username: string };

export async function createSessionToken(s: VendorSession): Promise<string> {
  return new SignJWT({ username: s.username })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(s.vendorId))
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
    return { vendorId: id, username: payload.username };
  } catch {
    return null;
  }
}

export async function setSessionCookie(s: VendorSession): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(s), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Data-access-layer check used by every vendor API handler. */
export async function getVendorSession(): Promise<VendorSession | null> {
  return verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
}
