import { connection } from "next/server";
import { json, serverError } from "@/server/http";
import { listMenu } from "@/server/repositories/menu";

export async function GET() {
  await connection(); // always read live availability; never prerender at build time
  try {
    const { categories, foods } = await listMenu();
    return json({
      categories,
      foods: foods.map((f) => ({
        id: f.id, slug: f.slug, categoryId: f.categoryId, name: f.name, description: f.description,
        priceSatang: f.priceSatang, imagePath: f.imagePath, isAvailable: f.isAvailable,
      })),
    });
  } catch (e) {
    return serverError(e);
  }
}
