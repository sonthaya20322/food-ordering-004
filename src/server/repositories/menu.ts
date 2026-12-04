import "server-only";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import type { MenuFood } from "@/domain/pricing";
import { db } from "../db";

export type Category = { id: number; slug: string; name: string };
export type Food = MenuFood & { slug: string; categoryId: number; description: string; imagePath: string };

type FoodRow = RowDataPacket & {
  id: number; slug: string; category_id: number; name: string; description: string;
  price_satang: number; image_path: string; is_available: number;
};

const toFood = (r: FoodRow): Food => ({
  id: r.id, slug: r.slug, categoryId: r.category_id, name: r.name, description: r.description,
  priceSatang: r.price_satang, imagePath: r.image_path, isAvailable: r.is_available === 1,
});

export async function listMenu(): Promise<{ categories: Category[]; foods: Food[] }> {
  const [cats] = await db().query<RowDataPacket[]>("SELECT id, slug, name FROM category_004_tb ORDER BY sort_order, id");
  const [foods] = await db().query<FoodRow[]>(
    `SELECT id, slug, category_id, name, description, price_satang, image_path, is_available
       FROM food_004_tb ORDER BY sort_order, id`,
  );
  return { categories: cats.map((c) => ({ id: c.id, slug: c.slug, name: c.name })), foods: foods.map(toFood) };
}

/** Foods for pricing inside the order transaction (shared lock so a sold-out toggle can't race the order). */
export async function foodsForPricing(conn: PoolConnection, ids: number[]): Promise<Map<number, MenuFood>> {
  if (!ids.length) return new Map();
  const [rows] = await conn.query<FoodRow[]>(
    `SELECT id, name, price_satang, is_available FROM food_004_tb WHERE id IN (?) LOCK IN SHARE MODE`,
    [ids],
  );
  return new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, priceSatang: r.price_satang, isAvailable: r.is_available === 1 }]));
}

export async function setFoodAvailability(id: number, isAvailable: boolean): Promise<boolean> {
  const [res] = await db().execute("UPDATE food_004_tb SET is_available = ? WHERE id = ?", [isAvailable ? 1 : 0, id]);
  return (res as { affectedRows: number }).affectedRows === 1;
}
