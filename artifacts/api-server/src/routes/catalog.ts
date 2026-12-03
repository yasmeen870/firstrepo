import { Router, type IRouter } from "express";
import {
  GetProductParams,
  GetProductResponse,
  GetStorefrontResponse,
  ListProductsQueryParams,
  ListProductsResponse,
} from "@workspace/api-zod";
import { products, storefront } from "../lib/catalog";

const router: IRouter = Router();

router.get("/storefront", (_req, res): void => {
  res.json(GetStorefrontResponse.parse(storefront));
});

router.get("/products", (req, res): void => {
  const parsed = ListProductsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "تعذر تطبيق عوامل التصفية." });
    return;
  }

  const { q, category, level, minPrice, maxPrice, sort } = parsed.data;
  const term = q?.trim().toLocaleLowerCase("ar");
  let filtered = products.filter((product) => {
    const searchable = [
      product.name,
      product.categoryName,
      product.description,
    ].join(" ").toLocaleLowerCase("ar");
    return (
      (!term || searchable.includes(term)) &&
      (!category || product.category === category) &&
      (!level || product.level === level) &&
      (minPrice === undefined || product.price >= minPrice) &&
      (maxPrice === undefined || product.price <= maxPrice)
    );
  });

  switch (sort) {
    case "price-asc":
      filtered = [...filtered].sort((a, b) => a.price - b.price);
      break;
    case "price-desc":
      filtered = [...filtered].sort((a, b) => b.price - a.price);
      break;
    case "rating":
      filtered = [...filtered].sort((a, b) => b.rating - a.rating);
      break;
    default:
      filtered = [...filtered].sort(
        (a, b) => Number(b.featured) - Number(a.featured),
      );
  }

  res.json(ListProductsResponse.parse(filtered));
});

router.get("/products/:id", (req, res): void => {
  const params = GetProductParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "معرّف المنتج غير صالح." });
    return;
  }
  const product = products.find((item) => item.id === params.data.id);
  if (!product) {
    res.status(404).json({ error: "المنتج غير موجود." });
    return;
  }
  res.json(GetProductResponse.parse(product));
});

export default router;
