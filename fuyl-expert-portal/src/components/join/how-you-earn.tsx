import { BadgePercent, CalendarClock, ShoppingBag, Wallet } from "lucide-react";
import { planProducts } from "@/lib/commission";
import type { CommissionPlan, ProductTerms } from "@/lib/domain/types";
import { inr } from "@/lib/format";
import { productName } from "@/lib/products";

/** What the expert earns on one product, as a sentence anyone can follow. */
function earnText(t: ProductTerms): string {
  const name = productName(t.product);
  if (t.feeType === "flat") return `You earn ${inr(t.own)} for each ${name} your customers buy.`;
  const example = Math.round((2000 * t.own) / 100);
  return `You earn ${t.own}% of the price of ${name}, before your customer's discount. For example, on a ₹2,000 order you earn ${inr(example)}, even though your customer pays less.`;
}

function repeatText(t: ProductTerms): string {
  if (t.repeat.kind === "first_only") return "Only each customer's first order earns.";
  if (t.repeat.kind === "none_after") return `When the same customer orders again, you earn for ${t.repeat.months} month${t.repeat.months === 1 ? "" : "s"} after their first order.`;
  if (t.repeat.kind === "reduced") return `Repeat orders earn ${t.repeat.percent}%.`;
  return "When the same customer orders again, you earn every time.";
}

const codeText = (t: ProductTerms) =>
  t.codeRequired ? "The customer needs to use your discount code for the order to count." : "It counts whether the customer uses your code or your link.";

function Row({ icon: Icon, children }: { icon: typeof Wallet; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-mint text-mint-ink">
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <span className="pt-1.5 text-[16px] leading-relaxed">{children}</span>
    </li>
  );
}

/**
 * The commission in plain sentences, with an example, instead of a table of
 * terms. Same numbers as the plan; the table is kept under "See it as a table".
 */
export function HowYouEarn({ plan, tds }: { plan: CommissionPlan; tds: { percent: number; threshold: number } }) {
  const products = planProducts(plan);
  if (plan.note) return <p className="rounded-xl bg-ember-wash p-4 text-[16px] text-ember-ink">{plan.note}</p>;
  return (
    <ul className="space-y-4">
      {products.map((t) => (
        <Row key={t.product} icon={ShoppingBag}>
          <span className="font-semibold">{earnText(t)}</span> <span className="text-muted-foreground">{repeatText(t)} {codeText(t)}</span>
        </Row>
      ))}
      <Row icon={BadgePercent}>
        Your customers get <span className="font-semibold">{plan.customerDiscountPercent}% off</span> with your code. Customers FUYL sends you through Free Consultations earn you the same, matched by their phone number or email.
      </Row>
      <Row icon={CalendarClock}>
        FUYL pays you <span className="font-semibold">every month</span>, once the {plan.holdDays}-day return window after delivery has passed. Returned, refunded or cancelled orders don&apos;t earn.
      </Row>
      <Row icon={Wallet}>
        Payment goes out once you&apos;ve earned at least <span className="font-semibold">{inr(plan.minPayout)}</span>; anything less carries over to the next month.
        {tds.percent ? ` ${tds.percent}% TDS is deducted once your commission passes ${inr(tds.threshold)} in a financial year, as Indian tax rules require.` : ""}
      </Row>
    </ul>
  );
}
