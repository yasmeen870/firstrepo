import { Router, type IRouter, type Request, type Response } from "express";
import {
  GetProductParams,
  GetProductResponse,
  GetStorefrontResponse,
  ListProductsQueryParams,
  ListProductsResponse,
} from "@workspace/api-zod";
import { getCatalog } from "../lib/catalog-store";

const router: IRouter = Router();

function reportCatalogFailure(req: Request, res: Response, error: unknown): void {
  req.log.error(
    { errorName: error instanceof Error ? error.name : "UnknownError" },
    "Supabase catalog request failed",
  );
  res.status(503).json({ error: "تعذر تحميل بيانات المتجر حاليًا." });
}

router.get("/storefront", async (req, res): Promise<void> => {
  try {
    const { storefront } = await getCatalog();
    res.json(GetStorefrontResponse.parse(storefront));
  } catch (error) {
    reportCatalogFailure(req, res, error);
  }
});

router.get("/products", async (req, res): Promise<void> => {
  const parsed = ListProductsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "تعذر تطبيق عوامل التصفية." });
    return;
  }

  const { q, category, level, minPrice, maxPrice, sort } = parsed.data;
  const term = q?.trim().toLocaleLowerCase("ar");
  try {
    const { products } = await getCatalog();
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
  } catch (error) {
    reportCatalogFailure(req, res, error);
  }
});

router.get("/products/:id", async (req, res): Promise<void> => {
  const params = GetProductParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "معرّف المنتج غير صالح." });
    return;
  }

  try {
    const { products } = await getCatalog();
    const product = products.find((item) => item.id === params.data.id);
    if (!product) {
      res.status(404).json({ error: "المنتج غير موجود." });
      return;
    }
    res.json(GetProductResponse.parse(product));
  } catch (error) {
    reportCatalogFailure(req, res, error);
  }
});

export default router;
