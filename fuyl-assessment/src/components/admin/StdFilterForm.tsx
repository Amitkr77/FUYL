import Link from "next/link";
import { btn, inputCls } from "@/components/admin/ui";
import type { Filters, filterOptions } from "@/std/admin";
import { AGE_OPTIONS } from "@/std/questions";

/**
 * The standard assessment's five filters (date, source/campaign, company,
 * age/gender, rules/prompt version). Used by the dashboard and the Companies
 * page, so the same filters apply to every panel.
 */
export function StdFilterForm({
  f,
  sp,
  opts,
  path,
  allTime,
}: {
  f: Filters;
  sp: Record<string, string | undefined>;
  opts: Awaited<ReturnType<typeof filterOptions>>;
  /** Where Apply and Reset go. */
  path: string;
  /** Offer "All time" as the first date choice (Companies' default). */
  allTime?: boolean;
}) {
  const sel = (name: string, value: string | undefined, options: { v: string; l: string }[], all = "All") => (
    <label className="text-xs text-muted">
      {name}
      <select name={name.toLowerCase()} defaultValue={value ?? ""} className={`${inputCls} mt-1 h-9 py-0`}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form action={path} className="mb-6 grid gap-3 rounded-2xl border border-line/60 bg-white p-4 sm:grid-cols-3 lg:grid-cols-6" method="get">
      <label className="text-xs text-muted">
        Days
        <select name="days" defaultValue={allTime && !sp.days ? "" : String(f.days)} className={`${inputCls} mt-1 h-9 py-0`}>
          {allTime && <option value="">All time</option>}
          {[7, 30, 90, 365].map((n) => (
            <option key={n} value={n}>
              Last {n} days
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-muted">
        From (custom)
        <input type="date" name="from" defaultValue={sp.from ?? ""} className={`${inputCls} mt-1 h-9 py-0`} />
      </label>
      <label className="text-xs text-muted">
        To (custom)
        <input type="date" name="to" defaultValue={sp.to ?? ""} className={`${inputCls} mt-1 h-9 py-0`} />
      </label>
      {sel("Source", f.source, opts.sources.map((s) => ({ v: s, l: s })))}
      {sel("Campaign", f.campaign, opts.campaigns.map((s) => ({ v: s, l: s })))}
      {sel("Company", f.company, [{ v: "none", l: "No company (public)" }, ...opts.companies.map((c) => ({ v: c.code, l: `${c.code} · ${c.name}` }))])}
      {sel("Age", f.age, AGE_OPTIONS.filter((o) => o.id !== "u18").map((o) => ({ v: o.id, l: o.label })))}
      {sel("Gender", f.gender, [
        { v: "female", l: "Female" },
        { v: "male", l: "Male" },
        { v: "na", l: "Prefer not to say" },
      ])}
      {sel("Rules", f.rules ? String(f.rules) : undefined, opts.rules.map((v) => ({ v: String(v), l: `Rules v${v}` })), "All versions")}
      {sel("Prompt", f.prompt ? String(f.prompt) : undefined, opts.prompts.map((v) => ({ v: String(v), l: `Prompt v${v}` })), "All versions")}
      <div className="flex items-end gap-2 lg:col-span-2">
        <button className={btn("primary", "sm")}>Apply</button>
        <Link href={path} className={btn("ghost", "sm")}>
          Reset
        </Link>
      </div>
    </form>
  );
}
