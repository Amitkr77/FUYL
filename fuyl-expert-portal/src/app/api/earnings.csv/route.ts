import { istDate } from "@/lib/time";
import { getEarnings, type EarningsSource } from "@/server/queries";

const SOURCE = { code: "Your code", link: "Your link", fuyl_lead: "FUYL lead" } as const;

function cell(v: string | number) {
  const s = String(v);
  // Quote, and defuse spreadsheet formula injection from customer-entered text.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const s = url.searchParams.get("source");
  const source: EarningsSource = s === "own" || s === "fuyl" ? s : "all";
  const d = await getEarnings(url.searchParams.get("period") ?? undefined, source);

  // Order ID masked and only first name and city, as the spec requires.
  const header = ["Date", "Order", "Customer", "City", "Product", "Source", "Net value (INR)", "Commission (INR)", "Status"];
  const lines = d.orders.map((o) =>
    [
      istDate(o.placedAt),
      `${o.storeOrderId.slice(0, 2)}••••${o.storeOrderId.slice(-2)}`,
      o.customerFirstName,
      o.customerCity,
      o.product,
      SOURCE[o.source],
      o.netValue,
      o.commission,
      o.status,
    ]
      .map(cell)
      .join(","),
  );
  const body = "\uFEFF" + [header.map(cell).join(","), ...lines].join("\r\n");
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="fuyl-earnings-${d.month}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
