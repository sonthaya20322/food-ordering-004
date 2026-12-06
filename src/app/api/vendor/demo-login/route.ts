import type { RowDataPacket } from "mysql2/promise";
import { connection } from "next/server";
import { db } from "@/server/db";
import { demoQuickLoginEnabled } from "@/server/demo";
import { crossSite, fail, json, serverError } from "@/server/http";
import { startSession } from "@/server/session";

const NOT_FOUND = () => fail(404, "NOT_FOUND", "ไม่พบหน้านี้");

/** Lets the login page know whether to show the presentation buttons. */
export async function GET() {
  await connection();
  return json({ enabled: demoQuickLoginEnabled() });
}

/** Presentation mode only: sign in as the shop account without a password. Absent (404) when the flag is off. */
export async function POST(req: Request) {
  if (!demoQuickLoginEnabled()) return NOT_FOUND();
  const blocked = crossSite(req);
  if (blocked) return blocked;
  try {
    const [rows] = await db().execute<RowDataPacket[]>("SELECT id, username FROM vendor_004_tb ORDER BY id LIMIT 1");
    if (!rows.length) return NOT_FOUND();
    const v = { vendorId: Number(rows[0].id), username: String(rows[0].username) };
    await startSession(v);
    return json({ username: v.username });
  } catch (e) {
    return serverError(e);
  }
}
