# ครัวตามสั่ง — Food Ordering (004)

ระบบสั่งอาหารสำหรับร้านอาหารตามสั่ง: ลูกค้าสั่งจากมือถือแล้วรับเลขคิว ร้านเห็นออเดอร์บนบอร์ดและเปลี่ยนสถานะทีละขั้น ลูกค้าเห็นสถานะของตัวเองทันที

Live: https://food-ordering-004.vercel.app

## ทำอะไรได้

**ลูกค้า** (`/`, `/checkout`, `/order/[token]`)
- ดูเมนูพร้อมรูปและราคา กรองตามหมวด
- ตะกร้า: เพิ่ม ลด ลบ ดูยอดรวม
- ใส่ชื่อ ยืนยัน รับเลขคิว (เลขคิวเริ่มใหม่ทุกวัน ไม่ซ้ำ ไม่ข้าม)
- ติดตามสถานะออเดอร์ของตัวเอง เห็นจำนวนคิวก่อนหน้าและเวลารอโดยประมาณ (คิดจากเวลาทำจริงของร้าน)
- เมื่ออาหารพร้อม: แบนเนอร์ สั่น และเสียงเตือน (ถ้าเปิดไว้)

**ร้าน** (`/vendor`, ต้องเข้าสู่ระบบ)
- เห็นออเดอร์ทั้งหมดของวัน: เลขคิว ชื่อ รายการ จำนวน ยอดรวม จำนวนออเดอร์ต่อสถานะ
- เปลี่ยนสถานะตามลำดับ Pending → Preparing → Ready → Completed ด้วยปุ่มเดียวต่อออเดอร์ (ข้ามหรือย้อนไม่ได้ ทั้งในหน้าจอและที่ API)
- รวมจำนวนจานที่ต้องทำตอนนี้ · ป้ายเตือนออเดอร์ที่รอนาน · ออเดอร์ค้างจากวันก่อน
- ดูออเดอร์ย้อนหลังได้ 30 วัน (อ่านอย่างเดียว)
- ปิดเมนูที่ของหมด (`/vendor/menu`) · พิมพ์โปสเตอร์ QR ลิงก์เมนู (`/vendor/qr`)

**จอเรียกคิว** (`/board`) สำหรับเปิดบนจอหน้าร้าน แสดงเฉพาะเลขคิวที่กำลังทำและพร้อมรับ ไม่แสดงชื่อลูกค้า

## ความปลอดภัย

- ราคาและยอดรวมคิดที่ server จากฐานข้อมูลเท่านั้น ค่าที่ client ส่งมาเกินจากที่กำหนดถูกตัดทิ้ง
- ตรวจข้อมูลทุกช่องด้วย zod (ชื่อ จำนวน รายการซ้ำ วันที่ สถานะ ขนาด body)
- กดยืนยันซ้ำหรือเน็ตหลุดแล้วส่งใหม่ ได้ออเดอร์เดิม (idempotency key)
- เปลี่ยนสถานะแบบ atomic (`UPDATE … WHERE status = expected`) สองแท็บกดพร้อมกันสำเร็จได้ครั้งเดียว
- ลิงก์ติดตามออเดอร์ใช้ token สุ่ม 256 bit เดาไม่ได้
- session ร้านเป็น JWT ใน cookie HttpOnly · SameSite=Lax · Secure · ตรวจ Origin ทุกคำขอที่เขียนข้อมูล
- ใส่รหัสผิด 5 ครั้งใน 15 นาที (ต่อชื่อผู้ใช้หรือ IP) ถูกล็อก
- security headers: CSP · `frame-ancestors 'none'` · HSTS · nosniff

## สแต็ก

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · MySQL/MariaDB (`mysql2`) · zod · jose · bcryptjs · Vitest · Playwright · Vercel

ทุกตารางลงท้ายด้วย `_004_tb` — ดู [`db/migrate.sql`](db/migrate.sql)

## รันบนเครื่อง

ต้องมี Node.js 22.9+ และ MySQL 8.0.16+ หรือ MariaDB 10.4+

1. `npm install`
2. สร้างไฟล์ `.env.local` (ไม่ขึ้น git) ใส่ค่าเหล่านี้:

   | ตัวแปร | ความหมาย |
   |---|---|
   | `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` | การเชื่อมต่อฐานข้อมูล |
   | `SESSION_SECRET` | สุ่มอย่างน้อย 32 ตัวอักษร (เช่น `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`) |
   | `VENDOR_USERNAME` `VENDOR_PASSWORD` | บัญชีร้านที่ `db:seed` สร้าง (รหัสอย่างน้อย 10 ตัว) |
   | `DB_POOL_LIMIT` | (ไม่บังคับ) จำนวน connection ต่อ instance ค่าเริ่มต้น 3 |
   | `DEMO_QUICK_LOGIN` | (ไม่บังคับ) `1` = โหมดนำเสนอ: หน้า `/vendor/login` มีปุ่มเข้าเป็นร้านค้าโดยไม่ต้องใส่รหัส และปุ่มไปหน้าลูกค้า · **ค่าเริ่มต้นปิด** ปิดทุกครั้งหลังนำเสนอ |

3. `npm run db:migrate` แล้ว `npm run db:seed` (รันซ้ำได้ ไม่สร้างข้อมูลซ้ำ)
4. `npm run dev` แล้วเปิด http://localhost:3000

## เทส

| คำสั่ง | ทดสอบอะไร |
|---|---|
| `npm run check:code` | lint + typecheck + build |
| `npm test` | กติกาธุรกิจ (สถานะ ราคา วันที่ การตรวจข้อมูล) |
| `npm run test:int` | repository กับฐานข้อมูลจริง รวมสั่งพร้อมกัน 20 ออเดอร์ |
| `npm run test:http` | API ทุกเส้นบน production build รวมกรณีโจมตี |
| `npm run e2e` | ใช้งานจริงบน browser ทั้ง desktop และมือถือ |

เทส integration / http / e2e ต้องใช้ฐานข้อมูลที่ชื่อลงท้าย `_test` ในไฟล์ `.env.test.local` (เทสจะไม่ยอมรันกับฐานข้อมูลอื่น)

## เครดิตภาพ

ภาพอาหารจาก [Unsplash](https://unsplash.com) ภายใต้ [Unsplash License](https://unsplash.com/license):
[กะเพรา](https://unsplash.com/photos/minced-pork-basil-over-rice-with-fried-egg-and-drinks-FXD2AES0y5A) ·
[ข้าวผัด](https://unsplash.com/photos/fried-rice-with-peas-and-carrots-rQX9eVpSFz8) ·
[ไข่เจียว](https://unsplash.com/photos/breakfast-omelet-with-ham-and-parsley-INgr5w7txig) ·
[ข้าวมันไก่](https://unsplash.com/photos/hainanese-chicken-rice-lunch-meal-vg3mQlbHyks) ·
[ข้าวหมูย่าง](https://unsplash.com/photos/food-photography-of-grilled-meat-with-rice-AvJX9o6w35U) ·
[ผัดไทย](https://unsplash.com/photos/stir-fried-noodles-with-shrimp-and-lime-8elpsqHaX94) ·
[ต้มยำกุ้ง](https://unsplash.com/photos/spicy-shrimp-soup-with-herbs-and-vegetables-_lgT5W2QBG4) ·
[แกงจืด](https://unsplash.com/photos/vegetable-soup-with-beans-and-lemon-grass-dOdtMzvjoc4) ·
[ชาเย็น](https://unsplash.com/photos/iced-milk-tea-and-coffee-HtHuoKZKVVE) ·
[น้ำมะนาว](https://unsplash.com/photos/a-glass-of-lemonade-with-limes-and-limes-U4mCZiti-aM) ·
[ข้าวเหนียวมะม่วง](https://unsplash.com/photos/a-black-plate-topped-with-rice-and-mango-slices-_Tqj6ZF5ZHM) ·
[น้ำเปล่า](https://unsplash.com/photos/white-and-blue-labeled-disposable-bottled-water-g016_NJoOUk)

ไอคอนจาก [Lucide](https://lucide.dev) (ISC) · ฟอนต์ Bai Jamjuree และ IBM Plex Sans Thai (SIL Open Font License)
