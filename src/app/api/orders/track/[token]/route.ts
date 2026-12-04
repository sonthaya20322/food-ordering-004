import { trackingTokenSchema } from "@/domain/schemas";
import { fail, json, serverError } from "@/server/http";
import { trackByToken } from "@/server/repositories/order";

export async function GET(_req: Request, ctx: RouteContext<"/api/orders/track/[token]">) {
  const { token } = await ctx.params;
  // Same answer for malformed and unknown tokens: nothing to learn by probing.
  if (!trackingTokenSchema.safeParse(token).success) return fail(404, "NOT_FOUND", "ไม่พบออเดอร์นี้");
  try {
    const view = await trackByToken(token);
    return view ? json(view) : fail(404, "NOT_FOUND", "ไม่พบออเดอร์นี้");
  } catch (e) {
    return serverError(e);
  }
}
