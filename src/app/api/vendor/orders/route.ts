import type { NextRequest } from "next/server";
import { isOrderStatus } from "@/domain/order-status";
import { shopDate, validateViewDate } from "@/domain/queue";
import { fail, json, requireVendor, serverError } from "@/server/http";
import { listVendorOrders } from "@/server/repositories/order";

const DATE_MSG = {
  FORMAT: "รูปแบบวันที่ไม่ถูกต้อง (YYYY-MM-DD)",
  FUTURE: "ดูออเดอร์ของวันในอนาคตไม่ได้",
  TOO_OLD: "ดูย้อนหลังได้ไม่เกิน 30 วัน",
} as const;

export async function GET(req: NextRequest) {
  const auth = await requireVendor();
  if (!auth.ok) return auth.res;
  const today = shopDate();
  const date = req.nextUrl.searchParams.get("date") ?? today;
  const check = validateViewDate(date, today);
  if (!check.ok) return fail(400, `DATE_${check.reason}`, DATE_MSG[check.reason]);
  const status = req.nextUrl.searchParams.get("status");
  if (status !== null && !isOrderStatus(status)) return fail(400, "BAD_STATUS", "สถานะไม่ถูกต้อง");
  try {
    const data = await listVendorOrders(date, status ?? undefined);
    return json({ date, today, readOnly: date !== today, ...data });
  } catch (e) {
    return serverError(e);
  }
}
