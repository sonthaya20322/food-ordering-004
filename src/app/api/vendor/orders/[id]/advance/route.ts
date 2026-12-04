import { advanceSchema, idParamSchema } from "@/domain/schemas";
import { crossSite, fail, json, readJson, requireVendor, serverError } from "@/server/http";
import { advanceOrder } from "@/server/repositories/order";

export async function POST(req: Request, ctx: RouteContext<"/api/vendor/orders/[id]/advance">) {
  const blocked = crossSite(req);
  if (blocked) return blocked;
  const auth = await requireVendor();
  if (!auth.ok) return auth.res;
  const id = idParamSchema.safeParse((await ctx.params).id);
  if (!id.success) return fail(404, "NOT_FOUND", "ไม่พบออเดอร์นี้");
  const body = await readJson(req, advanceSchema, 1_024);
  if (!body.ok) return body.res;
  try {
    const r = await advanceOrder(id.data, body.data.expectedStatus, auth.session.username);
    if (r.ok) return json({ status: r.status });
    if (r.code === "NOT_FOUND") return fail(404, "NOT_FOUND", "ไม่พบออเดอร์นี้");
    if (r.code === "FINISHED") return fail(409, "FINISHED", "ออเดอร์นี้ส่งมอบแล้ว เปลี่ยนสถานะต่อไม่ได้");
    return fail(409, "STATUS_CHANGED", "ออเดอร์นี้ถูกเปลี่ยนสถานะไปแล้ว กรุณาดูสถานะล่าสุด", { currentStatus: r.currentStatus });
  } catch (e) {
    return serverError(e);
  }
}
