import { z } from "zod";
import type { ProductTerms, RepeatRule } from "@/lib/domain/types";
import { PRODUCTS } from "@/lib/products";

/**
 * Reading commercials from a form: the admin plan editor and the expert's
 * own commercials step both post the same fields.
 */

const productSchema = z.object({
  feeType: z.enum(["flat", "percent"]),
  own: z.coerce.number().min(0),
  fuylLead: z.coerce.number().min(0),
  repeatKind: z.enum(["same", "first_only", "none_after"]),
  months: z.coerce.number().min(0).max(60),
  codeRequired: z.boolean(),
});

/** The terms that apply to every product. */
export const sharedTermsSchema = z.object({
  customerDiscountPercent: z.coerce.number().min(0, "The client discount can't be negative.").max(50, "The client discount can be at most 50%."),
  holdDays: z.coerce.number().refine((n) => [7, 10, 15].includes(n), "The buffer is 7, 10 or 15 days."),
  minPayout: z.coerce.number().min(0, "The minimum payout can't be negative.").max(100000, "The minimum payout can be at most ₹1,00,000."),
});

/** Read the product blocks (fields p_<product>_<field>). A string is an error message. */
export function productsFrom(form: FormData): ProductTerms[] | string {
  const out: ProductTerms[] = [];
  for (const id of form.getAll("products").map(String)) {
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
