import { checkoutSchema } from "@/domain/schemas";
import { crossSite, fail, json, readJson, serverError } from "@/server/http";
import { createOrder } from "@/server/repositories/order";

export async function POST(req: Request) {
  const blocked = crossSite(req);
  if (blocked) return blocked;
  const body = await readJson(req, checkoutSchema);
  if (!body.ok) return body.res;
  try {
    const r = await createOrder(body.data);
    if (!r.ok) {
      return r.code === "UNAVAILABLE"
        ? fail(409, "UNAVAILABLE", "มีรายการที่หมดแล้ว กรุณาเอาออกจากตะกร้า", { foodIds: r.foodIds })
        : fail(400, "UNKNOWN_FOOD", "มีรายการที่ไม่อยู่ในเมนู", { foodIds: r.foodIds });
    }
    return json({ orderNo: r.orderNo, trackingToken: r.trackingToken, totalSatang: r.totalSatang, replay: r.replay }, r.replay ? 200 : 201);
  } catch (e) {
    return serverError(e);
  }
}
