import { supabase } from "./supabase";

export type Product = {
  id: string;
  name: string;
  category: string;
  categoryName: string;
  price: number;
  oldPrice: number | null;
  image: string;
  images: string[];
  description: string;
  tag: string | null;
  rating: number;
  reviews: number;
  level: string;
  stock: number;
  featured: boolean;
};

export type Storefront = {
  categories: { id: string; name: string; image: string; count: number }[];
  featuredProducts: Product[];
  bestSellers: Product[];
};

type CategoryRow = {
  id: string;
  name: string;
  image: string;
  sort_order: number;
};

type ProductRow = {
  id: string;
  name: string;
  category_id: string;
  price: number | string;
  old_price: number | string | null;
  image: string;
  images: string[] | null;
  description: string;
  tag: string | null;
  rating: number | string;
  reviews: number;
  level: string;
  stock: number;
  featured: boolean;
  sort_order: number;
};

export async function getCatalog(): Promise<{
  products: Product[];
  storefront: Storefront;
}> {
  const [categoryResult, productResult] = await Promise.all([
    supabase.from("categories").select("id,name,image,sort_order").order("sort_order"),
    supabase
      .from("products")
      .select(
        "id,name,category_id,price,old_price,image,images,description,tag,rating,reviews,level,stock,featured,sort_order",
      )
      .order("sort_order"),
  ]);

  if (categoryResult.error || productResult.error) {
    const code = categoryResult.error?.code ?? productResult.error?.code ?? "unknown";
    throw new Error(`Supabase catalog read failed (${code}).`);
  }

  const categoryRows = (categoryResult.data ?? []) as CategoryRow[];
  const productRows = (productResult.data ?? []) as ProductRow[];
  const categoryNames = new Map(categoryRows.map((category) => [category.id, category.name]));
  const products: Product[] = productRows.map((row) => {
    const categoryName = categoryNames.get(row.category_id);
    if (!categoryName) {
      throw new Error(`Product ${row.id} refers to an unknown category.`);
    }

    return {
      id: row.id,
      name: row.name,
      category: row.category_id,
      categoryName,
      price: Number(row.price),
      oldPrice: row.old_price === null ? null : Number(row.old_price),
      image: row.image,
      images: row.images ?? [],
      description: row.description,
      tag: row.tag,
      rating: Number(row.rating),
      reviews: Number(row.reviews),
      level: row.level,
      stock: Number(row.stock),
      featured: Boolean(row.featured),
    };
  });

  const storefront: Storefront = {
    categories: categoryRows.map((category) => ({
      id: category.id,
      name: category.name,
      image: category.image,
      count: products.filter((product) => product.category === category.id).length,
    })),
    featuredProducts: products.filter((product) => product.oldPrice !== null),
    bestSellers: [...products]
      .sort((a, b) => b.reviews - a.reviews)
      .slice(0, 6),
  };

  return { products, storefront };
}
