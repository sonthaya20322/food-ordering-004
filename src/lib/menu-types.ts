export type MenuCategory = { id: number; slug: string; name: string };
export type MenuFoodItem = {
  id: number; slug: string; categoryId: number; name: string; description: string;
  priceSatang: number; imagePath: string; isAvailable: boolean;
};
export type MenuData = { categories: MenuCategory[]; foods: MenuFoodItem[] };
