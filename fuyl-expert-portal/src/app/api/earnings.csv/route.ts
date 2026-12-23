import { istDate } from "@/lib/time";
import { getEarnings } from "@/server/queries";

function cell(v: string | number) {
  const s = String(v);
  // Quote, and defuse spreadsheet formula injection from customer-entered text.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const d = await getEarnings(url.searchParams.get("period") ?? undefined, "all");

  // Order ID masked and only first name and city, as the spec requires.
  const header = ["Date", "Order", "Customer", "City", "Product", "Net value (INR)", "Commission (INR)", "Status"];
  const lines = d.orders.map((o) =>
    [
      istDate(o.placedAt),
      `${o.storeOrderId.slice(0, 2)}••••${o.storeOrderId.slice(-2)}`,
      o.customerFirstName,
      o.customerCity,
      o.product,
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
