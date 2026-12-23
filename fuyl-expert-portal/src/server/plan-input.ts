import { z } from "zod";
import type { ProductTerms, RepeatRule } from "@/lib/domain/types";
import { PRODUCTS } from "@/lib/products";

/**
 * Reading commercials from a form: the admin plan editor and the expert's
 * own commercials step both post the same fields.
 */

/** A number from a form field. Empty is an error, not 0 (which z.coerce would make it). */
const num = (label: string) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.coerce.number({ error: `Enter ${label}` }).refine(Number.isFinite, `Enter ${label}`),
  );

const productSchema = z.object({
  feeType: z.enum(["flat", "percent"]),
  own: num("the rate for your own clients").pipe(z.number().min(0, "Rates can't be negative")),
  fuylLead: num("the rate for FUYL leads").pipe(z.number().min(0, "Rates can't be negative")),
  repeatKind: z.enum(["same", "first_only", "none_after"]),
  months: z.coerce.number().min(0).max(60),
  codeRequired: z.boolean(),
});

/** The terms that apply to every product. */
export const sharedTermsSchema = z.object({
  customerDiscountPercent: num("the client discount").pipe(z.number().min(0, "The client discount can't be negative.").max(50, "The client discount can be at most 50%.")),
  holdDays: num("the buffer").pipe(z.number().refine((n) => [7, 10, 15].includes(n), "The buffer is 7, 10 or 15 days.")),
  minPayout: num("the minimum payout").pipe(z.number().min(0, "The minimum payout can't be negative.").max(100000, "The minimum payout can be at most ₹1,00,000.")),
});

/** Read the product blocks (fields p_<product>_<field>). A string is an error message. */
export function productsFrom(form: FormData): ProductTerms[] | string {
  const out: ProductTerms[] = [];
  for (const id of new Set(form.getAll("products").map(String))) {
    const info = PRODUCTS.find((x) => x.id === id);
    if (!info) continue;
    const g = (k: string) => form.get(`p_${id}_${k}`);
    const p = productSchema.safeParse({ feeType: g("feeType"), own: g("own"), fuylLead: g("fuylLead"), repeatKind: g("repeatKind"), months: g("months") ?? 0, codeRequired: g("codeRequired") === "on" });
    if (!p.success) return `${info.name}: ${p.error.issues[0]?.message ?? "check the values"}`;
    const v = p.data;
    const max = v.feeType === "flat" ? 10_000 : 50;
    if (v.own > max || v.fuylLead > max) return `${info.name}: ${v.feeType === "flat" ? "a flat fee can be at most ₹10,000 a unit" : "a rate can be at most 50%"}.`;
    if (v.repeatKind === "none_after" && v.months < 1) return `${info.name}: say for how many months repeat orders earn.`;
    const repeat: RepeatRule = v.repeatKind === "none_after" ? { kind: "none_after", months: Math.round(v.months) } : { kind: v.repeatKind };
    out.push({ product: info.id, feeType: v.feeType, own: v.own, fuylLead: v.fuylLead, repeat, codeRequired: v.codeRequired });
  }
  return out;
}

/** The older single-product fields, kept in step with the FUYL Complete+ block. */
export function legacyFields(products: ProductTerms[]) {
  const complete = products.find((x) => x.product === "complete") ?? products[0];
  return {
    feeType: complete?.feeType ?? ("percent" as const),
    flatFee: complete?.feeType === "flat" ? complete.own : 0,
    ownPercent: complete?.feeType === "percent" ? complete.own : 0,
    fuylLeadPercent: complete?.feeType === "percent" ? complete.fuylLead : 0,
    repeat: complete?.repeat ?? ({ kind: "same" } as RepeatRule),
  };
}
