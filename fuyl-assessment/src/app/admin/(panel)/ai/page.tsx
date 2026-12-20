import Link from "next/link";
import { AiSettingsForm } from "@/components/admin/AiSettingsForm";
import { Card, PageHeader, Stat } from "@/components/admin/ui";
import { requireAdminPage } from "@/lib/admin/auth";
import { getAiSettings } from "@/lib/aiSettings";
import { connectDB } from "@/lib/db";
import { env } from "@/lib/env";
import { StdReport } from "@/models/std";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI settings" };

const DAY = 86_400_000;

/** Ready reports from the last 30 days, with how they were written. */
async function recentReports() {
  await connectDB();
  const since = new Date(Date.now() - 30 * DAY);
  return StdReport.find({ createdAt: { $gte: since }, status: "ready" }, { provider: 1, usage: 1, "checker.result": 1, "checker.kind": 1 }).lean();
}

/** The standard assessment's report writer: provider, model and the last 30 days of use. */
export default async function AiSettingsPage() {
  await requireAdminPage(["admin"]);
  const [settings, reports] = await Promise.all([getAiSettings(), recentReports()]);
  const e = env();
  const keys = { openrouter: Boolean(e.OPENROUTER_API_KEY), groq: Boolean(e.GROQ_API_KEY) };
  const byAi = reports.filter((r) => r.checker?.kind !== "no_llm" && r.checker?.result !== "all_fallback").length;
  const cost = reports.reduce((s, r) => s + (r.usage?.costUsd ?? 0), 0);
  const costed = reports.filter((r) => typeof r.usage?.costUsd === "number").length;

  return (
    <>
      <PageHeader
        title="AI settings"
        description="The standard assessment's reports are written by AI from the rules engine's facts, then checked line by line; anything that fails the check uses the template wording."
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Reports (30 days)" value={reports.length} />
        <Stat label="Written by AI" value={reports.length ? `${Math.round((byAi / reports.length) * 100)}%` : "–"} hint={`${byAi} reports; the rest used templates`} />
        <Stat
          label="AI cost (30 days)"
          value={`$${cost.toFixed(cost < 1 ? 3 : 2)}`}
          hint={costed ? `avg $${(cost / costed).toFixed(4)} a report (OpenRouter)` : "Shown for reports written via OpenRouter"}
        />
      </div>
      <AiSettingsForm initial={settings} keys={keys} />
      <Card className="mt-6">
        <p className="text-sm text-muted">
          Daily limit: {e.STD_DAILY_REPORT_CAP} AI-written reports (STD_DAILY_REPORT_CAP); above it, reports use the templates. Reply budget:{" "}
          {e.STD_MAX_TOKENS.toLocaleString("en-IN")} tokens (STD_MAX_TOKENS). Failed lines and versions are in{" "}
          <Link href="/admin/standard" className="underline">
            Standard assessment → Report quality
          </Link>
          .
        </p>
      </Card>
    </>
  );
}
