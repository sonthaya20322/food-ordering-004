import { myTokensSchema } from "@/domain/schemas";
import { fail, json, serverError } from "@/server/http";
import { statusByTokens } from "@/server/repositories/order";

// GET /api/orders/mine?t=<token>,<token>  — one request for every order this device follows,
// so a customer with three orders costs one DB round trip per poll, not three.
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("t") ?? "";
  const parsed = myTokensSchema.safeParse(raw.split(",").filter(Boolean));
  if (!parsed.success) return fail(400, "BAD_TOKENS", "รายการออเดอร์ไม่ถูกต้อง");
  try {
    return json({ orders: await statusByTokens(parsed.data) });
  } catch (e) {
    return serverError(e);
  }
}
