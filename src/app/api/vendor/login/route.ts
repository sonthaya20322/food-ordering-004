import { loginSchema } from "@/domain/schemas";
import { clientIp, crossSite, fail, json, readJson, serverError } from "@/server/http";
import { isLockedOut, LOCK_MINUTES, recordAttempt, verifyVendor } from "@/server/repositories/vendor";
import { setSessionCookie } from "@/server/session";

export async function POST(req: Request) {
  const blocked = crossSite(req);
  if (blocked) return blocked;
  const body = await readJson(req, loginSchema, 2_048);
  if (!body.ok) return body.res;
  const { username, password } = body.data;
  const ip = clientIp(req);
  try {
    if (await isLockedOut(username, ip)) {
      return fail(429, "LOCKED", `ใส่รหัสผิดหลายครั้ง กรุณารอ ${LOCK_MINUTES} นาทีแล้วลองใหม่`);
    }
    const vendor = await verifyVendor(username, password);
    await recordAttempt(username, ip, !!vendor);
    if (!vendor) return fail(401, "BAD_CREDENTIALS", "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
    await setSessionCookie({ vendorId: vendor.id, username: vendor.username });
    return json({ username: vendor.username });
  } catch (e) {
    return serverError(e);
  }
}
