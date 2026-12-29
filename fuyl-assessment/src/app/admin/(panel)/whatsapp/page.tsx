import { WhatsAppSetup } from "@/components/admin/WhatsAppSetup";
import { PageHeader, Stat } from "@/components/admin/ui";
import { requireAdminPage } from "@/lib/admin/auth";
import { connectDB } from "@/lib/db";
import { env } from "@/lib/env";
import { TEMPLATE_BODY, TEMPLATE_BUTTON, TEMPLATE_FOOTER, buttonBase } from "@/lib/whatsapp/meta";
import { getWhatsAppView, missingForSending } from "@/lib/whatsapp/settings";
import { Delivery } from "@/models/std";

export const dynamic = "force-dynamic";
export const metadata = { title: "WhatsApp" };

const DAY = 86_400_000;

/** WhatsApp deliveries in the last 30 days, by status. */
async function recent() {
  await connectDB();
  const rows = await Delivery.aggregate<{ _id: string; n: number }>([
    { $match: { channel: "whatsapp", createdAt: { $gte: new Date(Date.now() - 30 * DAY) } } },
    { $group: { _id: "$status", n: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((r) => [r._id, r.n])) as Record<string, number>;
}

/** Report delivery on WhatsApp (Meta Cloud API): connection details, the message template, webhook and a test send. */
export default async function WhatsAppPage() {
  await requireAdminPage(["admin"]);
  const [view, counts] = await Promise.all([getWhatsAppView(), recent()]);
  const { APP_URL } = env();
  const app = APP_URL.replace(/\/$/, "");
  const sent = (counts.sent ?? 0) + (counts.delivered ?? 0) + (counts.read ?? 0);
  const missing = missingForSending({ ...view, accessToken: view.hasAccessToken ? "set" : undefined });
  const live = view.enabled && !missing.length && view.template?.status === "APPROVED";

  return (
    <>
      <PageHeader
        title="WhatsApp"
        description="Each report is sent on WhatsApp through Meta's WhatsApp Cloud API: the approved template, with the PDF attached and a button to the report page. It uses the same Meta account as the expert portal; the steps at the bottom show what to copy from there."
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Sending" value={live ? "On" : view.enabled ? "Waiting" : "Off"} hint={live ? "Reports go out on WhatsApp" : view.enabled ? "Needs complete details and an approved template" : "Deliveries are recorded as “logged”"} />
        <Stat label="Sent (30 days)" value={sent} hint={`${counts.delivered ?? 0} delivered · ${counts.read ?? 0} read`} />
        <Stat label="Failed (30 days)" value={counts.failed ?? 0} hint="Reasons in Analytics → Delivery" />
        <Stat label="Logged, not sent (30 days)" value={counts.logged ?? 0} hint="While sending was off" />
      </div>
      <WhatsAppSetup
        view={view}
        live={live}
        webhookUrl={`${app}/api/whatsapp/webhook`}
        template={{ body: TEMPLATE_BODY, footer: TEMPLATE_FOOTER, button: TEMPLATE_BUTTON, buttonBase: buttonBase(APP_URL) }}
      />
    </>
  );
}
