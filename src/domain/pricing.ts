// Prices an order from the SERVER's menu. Client-sent prices/totals are never read.
import { assertSatang } from "./money";

export type MenuFood = { id: number; name: string; priceSatang: number; isAvailable: boolean };
export type CartLine = { foodId: number; qty: number };
export type PricedLine = {
  foodId: number;
  foodName: string;
  unitPriceSatang: number;
  qty: number;
  lineTotalSatang: number;
};

export type PricingResult =
  | { ok: true; lines: PricedLine[]; totalSatang: number }
  | { ok: false; code: "UNKNOWN_FOOD" | "UNAVAILABLE"; foodIds: number[] };

export function priceOrder(lines: CartLine[], menu: ReadonlyMap<number, MenuFood>): PricingResult {
  const unknown = lines.filter((l) => !menu.has(l.foodId)).map((l) => l.foodId);
  if (unknown.length) return { ok: false, code: "UNKNOWN_FOOD", foodIds: unknown };

  const unavailable = lines.filter((l) => !menu.get(l.foodId)!.isAvailable).map((l) => l.foodId);
  if (unavailable.length) return { ok: false, code: "UNAVAILABLE", foodIds: unavailable };

  const priced = lines.map((l) => {
    const f = menu.get(l.foodId)!;
    return {
      foodId: f.id,
      foodName: f.name,
      unitPriceSatang: f.priceSatang,
      qty: l.qty,
      lineTotalSatang: assertSatang(f.priceSatang * l.qty),
    };
  });
  const totalSatang = assertSatang(priced.reduce((s, l) => s + l.lineTotalSatang, 0));
  return { ok: true, lines: priced, totalSatang };
}
