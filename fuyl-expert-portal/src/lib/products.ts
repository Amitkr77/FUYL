/** The products experts earn commission on. Each commission plan has one block of terms per product. */
export type ProductId = "complete" | "shaker";

export interface ProductInfo {
  id: ProductId;
  name: string;
  /** Shopify product handle: fuyl.in/products/<handle>. */
  handle: string;
}

export const PRODUCTS: ProductInfo[] = [
  { id: "complete", name: "FUYL Complete+", handle: "fuyl-complete" },
  { id: "shaker", name: "FUYL Shaker Bottle", handle: "fuyl-shaker-bottle" },
];

export const PRODUCT = PRODUCTS[0].name;
export const PRODUCT_OPTIONS = [`${PRODUCT} · 15 sachets`, `${PRODUCT} · 30 sachets`];

export const productName = (id: ProductId) => PRODUCTS.find((p) => p.id === id)?.name ?? id;

/** Which product a store line item is, from its title or handle; undefined for anything else. */
export function productOf(titleOrHandle: string | undefined): ProductId | undefined {
  const t = (titleOrHandle ?? "").toLowerCase();
  if (/shaker/.test(t)) return "shaker";
  if (/complete/.test(t)) return "complete";
  return undefined;
}

/** The one standard commission plan every new expert starts from (they can propose changes). */
export const STANDARD_PLAN_ID = "plan-standard";
