// Input validation at the system edge. Unknown fields (price, total, status...) are stripped, never trusted.
import { z } from "zod";
import { ORDER_STATUSES, ORDER_TYPES } from "./order-status";

export const MAX_LINES = 20;
export const MAX_QTY = 20;
export const MAX_TOTAL_QTY = 50;
export const NAME_MAX = 40;

// Thai, Latin letters, digits, space and . - ' only; no control chars, no markup.
const NAME_RE = /^[฀-๿A-Za-z0-9 .\-']+$/;

export const customerNameSchema = z
  .string({ error: "กรุณากรอกชื่อ" })
  .transform((s) => s.normalize("NFC").replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "กรุณากรอกชื่อ")
      .max(NAME_MAX, `ชื่อยาวได้ไม่เกิน ${NAME_MAX} ตัวอักษร`)
      .regex(NAME_RE, "ใช้ได้เฉพาะตัวอักษรไทย อังกฤษ ตัวเลข เว้นวรรค และ . - '"),
  );

const lineSchema = z.object({
  foodId: z.number({ error: "รหัสอาหารไม่ถูกต้อง" }).int().positive().max(1_000_000),
  qty: z
    .number({ error: "จำนวนต้องเป็นตัวเลข" })
    .int("จำนวนต้องเป็นจำนวนเต็ม")
    .min(1, "จำนวนอย่างน้อย 1")
    .max(MAX_QTY, `สั่งได้ไม่เกิน ${MAX_QTY} ต่อรายการ`),
});

export const checkoutSchema = z
  .object({
    customerName: customerNameSchema,
    items: z
      .array(lineSchema, { error: "ตะกร้าไม่ถูกต้อง" })
      .min(1, "ตะกร้ายังว่าง")
      .max(MAX_LINES, `สั่งได้ไม่เกิน ${MAX_LINES} รายการต่อออเดอร์`),
    idempotencyKey: z.uuid({ error: "คำขอไม่ถูกต้อง" }),
    // Older pages that predate the choice send nothing: those orders are eaten at the shop.
    orderType: z.enum(ORDER_TYPES, { error: "เลือกทานที่ร้านหรือกลับบ้าน" }).default("DineIn"),
  })
  .superRefine((v, ctx) => {
    const ids = v.items.map((i) => i.foodId);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "มีรายการอาหารซ้ำในตะกร้า" });
    }
    const totalQty = v.items.reduce((s, i) => s + i.qty, 0);
    if (totalQty > MAX_TOTAL_QTY) {
      ctx.addIssue({ code: "custom", path: ["items"], message: `สั่งรวมได้ไม่เกิน ${MAX_TOTAL_QTY} ชิ้นต่อออเดอร์` });
    }
  });
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const advanceSchema = z.object({
  expectedStatus: z.enum(ORDER_STATUSES, { error: "สถานะไม่ถูกต้อง" }),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, "กรุณากรอกชื่อผู้ใช้").max(40),
  password: z.string().min(1, "กรุณากรอกรหัสผ่าน").max(200),
});

export const foodToggleSchema = z.object({ isAvailable: z.boolean({ error: "ค่าต้องเป็น true/false" }) });

export const trackingTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
/** The orders one device is following: 1-10 distinct tracking tokens. */
export const MY_ORDERS_MAX = 10;
export const myTokensSchema = z
  .array(trackingTokenSchema)
  .min(1)
  .max(MY_ORDERS_MAX)
  .refine((t) => new Set(t).size === t.length, "ซ้ำกัน");
export const idParamSchema = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);

/** Flatten zod issues into { field: message } for per-field form errors. */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const key = i.path.length ? i.path.join(".") : "_";
    out[key] ??= i.message;
  }
  return out;
}
