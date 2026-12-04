import { foodToggleSchema, idParamSchema } from "@/domain/schemas";
import { crossSite, fail, json, readJson, requireVendor, serverError } from "@/server/http";
import { setFoodAvailability } from "@/server/repositories/menu";

export async function PATCH(req: Request, ctx: RouteContext<"/api/vendor/foods/[id]">) {
  const blocked = crossSite(req);
  if (blocked) return blocked;
  const auth = await requireVendor();
  if (!auth.ok) return auth.res;
  const id = idParamSchema.safeParse((await ctx.params).id);
  if (!id.success) return fail(404, "NOT_FOUND", "ไม่พบเมนูนี้");
  const body = await readJson(req, foodToggleSchema, 512);
  if (!body.ok) return body.res;
  try {
    const ok = await setFoodAvailability(id.data, body.data.isAvailable);
    return ok ? json({ id: id.data, isAvailable: body.data.isAvailable }) : fail(404, "NOT_FOUND", "ไม่พบเมนูนี้");
  } catch (e) {
    return serverError(e);
  }
}
