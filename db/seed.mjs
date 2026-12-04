// Seed menu + vendor account. Idempotent: upserts by slug/username ("fill what is missing").
// Vendor password comes from env VENDOR_PASSWORD only (no default; min 10 chars).
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";
import { dbConfigFromEnv } from "./env.mjs";

const categories = [
  { slug: "rice", name: "ข้าวจานเดียว", sort: 1 },
  { slug: "noodle", name: "เส้น", sort: 2 },
  { slug: "soup", name: "ต้ม/แกง", sort: 3 },
  { slug: "drink-dessert", name: "เครื่องดื่ม/ของหวาน", sort: 4 },
];

// price in baht (converted to satang below)
const foods = [
  ["kaprao", "rice", "ข้าวกะเพราหมูสับไข่ดาว", "กะเพราผัดไฟแรง หมูสับ ไข่ดาวกรอบ", 60],
  ["fried-rice", "rice", "ข้าวผัดหมู", "ข้าวผัดหอมกระทะ หมูนุ่ม ผักรวม", 55],
  ["omelette-rice", "rice", "ข้าวไข่เจียว", "ไข่เจียวฟูกรอบนอก เสิร์ฟพร้อมข้าวสวย", 40],
  ["chicken-rice", "rice", "ข้าวมันไก่", "ไก่ต้มนุ่ม ข้าวมันหอม น้ำจิ้มเต้าเจี้ยว", 50],
  ["grilled-pork-rice", "rice", "ข้าวหมูย่าง", "หมูย่างหมักซีอิ๊ว เสิร์ฟพร้อมข้าวสวย", 55],
  ["pad-thai", "noodle", "ผัดไทยกุ้งสด", "เส้นจันท์ผัดซอสมะขาม กุ้งสด ถั่วงอก", 70],
  ["tom-yum", "soup", "ต้มยำกุ้ง", "น้ำซุปเปรี้ยวเผ็ด ตะไคร้ ใบมะกรูด", 120],
  ["clear-soup", "soup", "แกงจืดผักรวม", "น้ำซุปใส ผักสด รสกลมกล่อม", 60],
  ["thai-tea", "drink-dessert", "ชาเย็น", "ชาเย็นหวานมัน ใส่น้ำแข็ง", 35],
  ["lime-drink", "drink-dessert", "น้ำมะนาว", "มะนาวคั้นสด เปรี้ยวหวานชื่นใจ", 30],
  ["mango-sticky-rice", "drink-dessert", "ข้าวเหนียวมะม่วง", "มะม่วงสุก ข้าวเหนียวมูนกะทิ", 60],
  ["water", "drink-dessert", "น้ำเปล่า", "น้ำดื่มขวดเย็น", 10],
];

const vendorUser = process.env.VENDOR_USERNAME || "vendor";
const vendorPass = process.env.VENDOR_PASSWORD ?? "";
if (vendorPass.length < 10) throw new Error("VENDOR_PASSWORD must be set (>= 10 chars); no default password");

const conn = await mysql.createConnection(dbConfigFromEnv());
try {
  await conn.beginTransaction();
  for (const c of categories) {
    await conn.execute(
      `INSERT INTO category_004_tb (slug, name, sort_order) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), sort_order = VALUES(sort_order)`,
      [c.slug, c.name, c.sort],
    );
  }
  const [cats] = await conn.query("SELECT id, slug FROM category_004_tb");
  const catId = Object.fromEntries(cats.map((r) => [r.slug, r.id]));
  let sort = 0;
  for (const [slug, cat, name, desc, baht] of foods) {
    sort += 1;
    // is_available is NOT overwritten on re-seed: the vendor's sold-out toggle survives.
    await conn.execute(
      `INSERT INTO food_004_tb (slug, category_id, name, description, price_satang, image_path, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE category_id = VALUES(category_id), name = VALUES(name),
         description = VALUES(description), price_satang = VALUES(price_satang),
         image_path = VALUES(image_path), sort_order = VALUES(sort_order)`,
      [slug, catId[cat], name, desc, baht * 100, `/menu/${slug}.webp`, sort],
    );
  }
  const hash = await bcrypt.hash(vendorPass, 12);
  await conn.execute(
    `INSERT INTO vendor_004_tb (username, password_hash) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`,
    [vendorUser, hash],
  );
  await conn.commit();
  const [[n]] = await conn.query(
    "SELECT (SELECT COUNT(*) FROM category_004_tb) c, (SELECT COUNT(*) FROM food_004_tb) f, (SELECT COUNT(*) FROM vendor_004_tb) v",
  );
  console.log(`OK - seeded: ${n.c} categories, ${n.f} foods, ${n.v} vendor account(s)`);
} catch (e) {
  await conn.rollback();
  throw e;
} finally {
  await conn.end();
}
