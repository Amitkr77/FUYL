import "server-only";
import type { ProductId } from "@/lib/products";
import { PRODUCTS } from "@/lib/products";
import { env } from "./env";

/** Last known shop prices (₹, GST included), used when the shop can't be reached. */
const FALLBACK: Record<ProductId, number> = { complete: 1499, shaker: 499 };

/**
 * The price of one unit of each product, read from the shop's public product
 * data (fuyl.in/products/<handle>.js), refreshed every few hours. Used for the
 * worked examples experts see when they set their commission.
 */
export async function shopPrices(): Promise<Record<ProductId, number>> {
  const base = env().STORE_URL.replace(/\/$/, "");
  const out = { ...FALLBACK };
  await Promise.all(
    PRODUCTS.map(async (p) => {
      try {
        const res = await fetch(`${base}/products/${p.handle}.js`, { next: { revalidate: 6 * 3600 }, signal: AbortSignal.timeout(5000) });
        if (!res.ok) return;
        const body = (await res.json()) as { price?: number };
        if (typeof body.price === "number" && body.price > 0) out[p.id] = Math.round(body.price) / 100;
      } catch {
        // Keep the last known price.
      }
    }),
  );
  return out;
}
