import type { NextRequest } from "next/server";
import { shopDate, validateViewDate } from "@/domain/queue";
import { fail, json, requireVendor, serverError } from "@/server/http";
import { salesForDate } from "@/server/repositories/sales";

const DATE_MSG = {
  FORMAT: "รูปแบบวันที่ไม่ถูกต้อง (YYYY-MM-DD)",
  FUTURE: "ดูยอดขายของวันในอนาคตไม่ได้",
  TOO_OLD: "ดูย้อนหลังได้ไม่เกิน 30 วัน",
} as const;

export async function GET(req: NextRequest) {
  const auth = await requireVendor();
  if (!auth.ok) return auth.res;
  const today = shopDate();
  const date = req.nextUrl.searchParams.get("date") ?? today;
  const check = validateViewDate(date, today);
  if (!check.ok) return fail(400, `DATE_${check.reason}`, DATE_MSG[check.reason]);
  try {
    const sales = await salesForDate(date);
    return json({ date, today, ...sales });
  } catch (e) {
    return serverError(e);
  }
}
