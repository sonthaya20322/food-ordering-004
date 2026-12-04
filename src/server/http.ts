import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { fieldErrors } from "@/domain/schemas";
import { getVendorSession, type VendorSession } from "./session";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

export function fail(status: number, code: string, message: string, extra?: Record<string, unknown>): Response {
  return json({ error: { code, message, ...extra } }, status);
}

/** Reject cross-site browser writes (CSRF). Browsers always send Origin on POST/PATCH. */
export function crossSite(req: Request): Response | null {
  const origin = req.headers.get("origin");
  if (!origin) return null; // non-browser client: cookies are the only authority and are checked separately
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    if (host && new URL(origin).host === host) return null;
  } catch {
    /* malformed origin */
  }
  return fail(403, "FORBIDDEN_ORIGIN", "คำขอนี้ไม่ได้มาจากหน้าเว็บของร้าน");
}

/** Parse a JSON body with a size cap and a schema. */
export async function readJson<T extends z.ZodType>(req: Request, schema: T, maxBytes = 16_384):
  Promise<{ ok: true; data: z.infer<T> } | { ok: false; res: Response }> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    return { ok: false, res: fail(415, "UNSUPPORTED_MEDIA_TYPE", "ต้องส่งข้อมูลแบบ JSON") };
  }
  const text = await req.text();
  if (text.length > maxBytes) return { ok: false, res: fail(413, "TOO_LARGE", "ข้อมูลใหญ่เกินไป") };
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, res: fail(400, "BAD_JSON", "รูปแบบข้อมูลไม่ถูกต้อง") };
  }
  const r = schema.safeParse(body);
  if (!r.success) {
    return { ok: false, res: fail(400, "VALIDATION", "ข้อมูลไม่ถูกต้อง", { fields: fieldErrors(r.error) }) };
  }
  return { ok: true, data: r.data };
}

export async function requireVendor(): Promise<{ ok: true; session: VendorSession } | { ok: false; res: Response }> {
  let session: VendorSession | null;
  try {
    session = await getVendorSession();
  } catch (e) {
    return { ok: false, res: serverError(e) };
  }
  if (!session) return { ok: false, res: fail(401, "UNAUTHENTICATED", "กรุณาเข้าสู่ระบบร้านค้า") };
  return { ok: true, session };
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/** Last-resort handler: log server-side, never leak SQL/stack to the client. */
export function serverError(e: unknown): Response {
  unstable_rethrow(e); // Next.js control-flow signals (e.g. prerender bail-out from cookies()) are not app errors
  console.error("[api]", e);
  return fail(500, "SERVER_ERROR", "ระบบขัดข้องชั่วคราว กรุณาลองใหม่");
}
