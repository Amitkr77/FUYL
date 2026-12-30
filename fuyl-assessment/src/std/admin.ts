import "server-only";
import type { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { countOrders, shopifyConfigured } from "@/lib/shopify";
import { AppSetting } from "@/models/admin";
import { Company, Consent, ConsultShare, Contact, Delivery, FunnelEvent, StdAssessment, StdReport } from "@/models/std";
import { AREA, CONCERN, DISCOUNT, type AreaId } from "./rules";
import { AGE_OPTIONS, CURRENT_SUPPLEMENTS, PILLARS, QUESTION } from "./questions";
import { screens } from "./flow";
import type { Scores } from "./score";

/**
 * Admin Dashboard and B2B View v1: eight panels, five filters, and the HR page.
 * Everything is computed on page load from stored data (no extra infrastructure).
 */

export interface Filters {
  days: number;
  from?: Date;
  to?: Date;
  source?: string;
  campaign?: string;
  /** A company code, "none" for non-company traffic, or empty for all. */
  company?: string;
  age?: string;
  gender?: string;
  rules?: number;
  prompt?: number;
  /** No date limit (Companies, when no date is chosen). */
  allTime?: boolean;
}

const DAY = 86_400_000;

export function parseFilters(sp: Record<string, string | undefined>): Filters {
  const days = [7, 30, 90, 365].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00+05:30`) : undefined);
  const s = (v?: string) => (v && v.trim() ? v.trim().slice(0, 60) : undefined);
  return {
    days,
    from: date(sp.from),
    to: date(sp.to) && new Date(date(sp.to)!.getTime() + DAY),
    source: s(sp.source),
    campaign: s(sp.campaign),
    company: s(sp.company)?.toUpperCase().replace("NONE", "none"),
    age: s(sp.age),
    gender: s(sp.gender),
    rules: Number(sp.rules) || undefined,
    prompt: Number(sp.prompt) || undefined,
  };
}

function range(f: Filters) {
  const to = f.to ?? new Date();
  const from = f.from ?? (f.allTime ? new Date(0) : new Date(to.getTime() - f.days * DAY));
  return { from, to };
}

function assessmentQuery(f: Filters) {
  const { from, to } = range(f);
  const q: Record<string, unknown> = { createdAt: { $gte: from, $lt: to } };
  if (f.source) q["utm.source"] = f.source;
  if (f.campaign) q["utm.campaign"] = f.campaign;
  if (f.company === "none") q.company = { $in: [null, ""] };
  else if (f.company) q.company = f.company;
  if (f.age) q.ageBand = f.age;
  if (f.gender) q.gender = f.gender;
  if (f.rules) q.rulesVersion = f.rules;
  return q;
}

/** Funnel events matching the filters. `list` (the filtered assessments) narrows to report visits for a prompt version. */
function eventQuery(f: Filters, list: { sid?: string }[]) {
  const { from, to } = range(f);
  const ev: Record<string, unknown> = { at: { $gte: from, $lt: to } };
  if (f.source) ev.source = f.source;
  if (f.campaign) ev.campaign = f.campaign;
  if (f.company === "none") ev.company = { $in: [null, ""] };
  else if (f.company) ev.company = f.company;
  if (f.age) ev.age = f.age;
  if (f.gender) ev.gender = f.gender;
  if (f.rules) ev.rulesVersion = f.rules;
  if (f.prompt) ev.sid = { $in: list.map((a) => a.sid).filter(Boolean) };
  return ev;
}

type Row = { key: string; label: string; n: number };
const ranked = (m: Map<string, number>, label: (k: string) => string = (k) => k): Row[] =>
  [...m.entries()].map(([key, n]) => ({ key, label: label(key), n })).sort((a, b) => b.n - a.n);
const bump = (m: Map<string, number>, k: string | undefined | null, by = 1) => {
  if (k) m.set(k, (m.get(k) ?? 0) + by);
};

type A = {
  _id: Types.ObjectId;
  contactId: Types.ObjectId;
  createdAt: Date;
  allAreas: string[];
  priorities: string[];
  concerns: string[];
  currentSupplements: string[];
  somethingElse?: string;
  ageBand?: string;
  gender?: string;
  diet?: string;
  wellness?: number;
  band?: string;
  scores?: Scores;
  bmi?: { band?: string };
  safety?: { count?: number; pregnant?: boolean };
  company?: string;
  sid?: string;
  rulesVersion?: number;
  utm?: { source?: string; campaign?: string };
};

async function loadAssessments(f: Filters): Promise<A[]> {
  await connectDB();
  const list = (await StdAssessment.find(assessmentQuery(f), { answers: 0 }).sort({ createdAt: -1 }).limit(50_000).lean()) as unknown as A[];
  if (!f.prompt) return list;
  const keep = new Set(
    (await StdReport.find({ assessmentId: { $in: list.map((a) => a._id) }, promptVersion: f.prompt }, { assessmentId: 1 }).lean()).map((r) => String(r.assessmentId)),
  );
  return list.filter((a) => keep.has(String(a._id)));
}

type CrossGroup = { key: string; label: string; members: A[] };

/** Concerns (rows, most picked overall first) against groups (columns): how many in each group picked each concern. */
function crossTable(groups: CrossGroup[], base: A[], limit = 15) {
  const overall = new Map<string, number>();
  for (const a of base) for (const c of a.concerns ?? []) bump(overall, c);
  const rows = ranked(overall, (c) => CONCERN[c]?.label ?? c)
    .slice(0, limit)
    .map((r) => ({
      key: r.key,
      label: r.label,
      area: AREA[CONCERN[r.key]?.area as AreaId]?.name ?? "",
      cells: groups.map((g) => g.members.filter((a) => (a.concerns ?? []).includes(r.key)).length),
    }));
  return { groups: groups.map((g) => ({ key: g.key, label: g.label, n: g.members.length })), rows };
}

const SCREEN_LABEL = (id: string) => {
  if (id.startsWith("F-")) return `Follow-up: ${AREA[id.slice(2) as AreaId]?.name ?? id}`;
  const parts = id.split("+");
  return parts.map((p) => `${p} · ${(QUESTION[p]?.text ?? p).slice(0, 60)}`).join(" / ");
};

export async function dashboard(f: Filters) {
  const list = await loadAssessments(f);
  const { from, to } = range(f);
  const total = list.length;

  // 1. Funnel (anonymous events). Every filter applies: age and gender count
  // visitors from the moment they answered those questions; a prompt version
  // exists only once a report is written, so it narrows the funnel to those visits.
  const ev = eventQuery(f, list);
  const steps = await FunnelEvent.aggregate<{ _id: { step: string; screen: string | null }; n: number }>([
    { $match: ev },
    { $group: { _id: { step: "$step", screen: "$screen" }, sids: { $addToSet: "$sid" } } },
    { $project: { n: { $size: "$sids" } } },
  ]);
  const stepCount = (step: string) => steps.filter((s) => s._id.step === step).reduce((m, s) => Math.max(m, s.n), 0);
  const screenMap = new Map<string, number>();
  for (const s of steps) if (s._id.step === "screen" && s._id.screen) screenMap.set(s._id.screen, s.n);
  // Screens in quiz order (a typical path), then anything else seen.
  const order = screens({ P1: "25-34", P2: "female", PR1: { ids: ["GUT", "ENE", "STR", "SLP", "IMM"] }, PR2: ["GUT", "ENE", "STR"] }).map((s) => s.id);
  const screenRows = [...screenMap.entries()]
    .map(([id, n]) => ({ id, label: SCREEN_LABEL(id), n, pos: order.indexOf(id) === -1 ? 50 + id.charCodeAt(0) : order.indexOf(id) }))
    .sort((a, b) => a.pos - b.pos);
  const shopClicks = steps.filter((s) => s._id.step === "shop_click").reduce((m, s) => m + s.n, 0);
  const funnel = {
    note: [
      f.age || f.gender ? "Age and gender count visitors from the moment they answered those questions." : "",
      f.prompt ? "A prompt version exists only once a report is written, so the funnel shows those visits only." : "",
    ]
      .filter(Boolean)
      .join(" "),
    started: stepCount("start"),
    under18: stepCount("under18"),
    contactView: stepCount("contact_view"),
    submitted: total,
    viewed: list.length ? await StdReport.countDocuments({ assessmentId: { $in: list.map((a) => a._id) }, viewedAt: { $exists: true } }) : 0,
    shopClicked: list.length ? await StdReport.countDocuments({ assessmentId: { $in: list.map((a) => a._id) }, shopClickedAt: { $exists: true } }) : 0,
    shopClicks,
    screens: screenRows,
    purchases: await purchases(f, from, to),
  };

  // 2. Demand
  const areas = new Map<string, number>();
  const top = new Map<string, number>();
  const concernsByArea = new Map<string, Map<string, number>>();
  const supps = new Map<string, number>();
  const somethingElse: { text: string; at: Date }[] = [];
  for (const a of list) {
    for (const x of a.allAreas ?? []) bump(areas, x);
    for (const x of a.priorities ?? []) bump(top, x);
    for (const c of a.concerns ?? []) {
      const area = CONCERN[c]?.area ?? "?";
      if (!concernsByArea.has(area)) concernsByArea.set(area, new Map());
      bump(concernsByArea.get(area)!, c);
    }
    for (const s of a.currentSupplements ?? []) bump(supps, s);
    if (a.somethingElse) somethingElse.push({ text: a.somethingElse, at: a.createdAt });
  }
  const areaName = (k: string) => AREA[k as AreaId]?.name ?? k;
  const demand = {
    areas: ranked(areas, areaName),
    top: ranked(top, areaName),
    concerns: [...concernsByArea.entries()]
      .map(([area, m]) => ({ area, name: areaName(area), rows: ranked(m, (c) => CONCERN[c]?.label ?? c), n: [...m.values()].reduce((s, v) => s + v, 0) }))
      .sort((p, q) => q.n - p.n),
    supplements: ranked(supps, (k) => CURRENT_SUPPLEMENTS.find((o) => o.id === k)?.label ?? k),
    somethingElse: somethingElse.slice(0, 50),
  };

  // Cross-views for pitching: concerns by age band x gender, and among people
  // already taking a multivitamin or protein. Cells are the share of each group.
  const ageLabel = (id?: string) => AGE_OPTIONS.find((o) => o.id === id)?.label ?? "Age not given";
  const ageGender: CrossGroup[] = [];
  for (const age of [...AGE_OPTIONS.map((o) => o.id), undefined])
    for (const [g, gl] of [["female", "Women"], ["male", "Men"], ["na", "Gender not given"]] as const) {
      const members = list.filter((a) => (a.ageBand ?? undefined) === age && (a.gender === g || (g === "na" && a.gender !== "female" && a.gender !== "male")));
      if (members.length) ageGender.push({ key: `${age ?? "none"}:${g}`, label: `${gl} ${ageLabel(age)}`, members });
    }
  const takes = (id: string) => (a: A) => (a.currentSupplements ?? []).includes(id);
  const suppGroups: CrossGroup[] = [
    { key: "all", label: "Everyone", members: list },
    { key: "multivitamin", label: "Taking a multivitamin", members: list.filter(takes("multivitamin")) },
    { key: "protein", label: "Taking protein powder", members: list.filter(takes("protein")) },
    { key: "neither", label: "Taking neither", members: list.filter((a) => !takes("multivitamin")(a) && !takes("protein")(a)) },
  ];
  const cross = { ageGender: crossTable(ageGender, list), supplements: crossTable(suppGroups, list) };

  // 3. Audience
  const by = (key: (a: A) => string | undefined) => {
    const m = new Map<string, number>();
    for (const a of list) bump(m, key(a) ?? "Not given");
    return ranked(m);
  };
  const audience = {
    age: by((a) => AGE_OPTIONS.find((o) => o.id === a.ageBand)?.label ?? a.ageBand),
    gender: by((a) => ({ male: "Male", female: "Female", na: "Prefer not to say" })[a.gender ?? ""] ?? a.gender),
    diet: by((a) => a.diet),
    bmi: by((a) => a.bmi?.band ?? "Not given"),
    /** The 25–50 target: 25–44 is fully inside it; 45–54 runs past 50. */
    target: {
      core: list.filter((a) => a.ageBand === "25-34" || a.ageBand === "35-44").length,
      wide: list.filter((a) => a.ageBand === "25-34" || a.ageBand === "35-44" || a.ageBand === "45-54").length,
    },
    safety: list.filter((a) => (a.safety?.count ?? 0) > 0).length,
    pregnant: list.filter((a) => a.safety?.pregnant).length,
  };

  // 4. Scores
  const bands = by((a) => a.band);
  const pillarAvg = PILLARS.map((p) => {
    const vals = list.map((a) => a.scores?.pillars?.find((x) => x.id === p.id)?.score).filter((v): v is number => typeof v === "number");
    return { id: p.id, name: p.name, avg: vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : 0 };
  });
  const pulled = new Map<string, number>();
  for (const a of list) for (const p of a.scores?.pillars ?? []) if (p.pulledDown) bump(pulled, `${p.name}: ${p.pulledDown.answer} (${p.pulledDown.qid})`);
  const scores = {
    avg: total ? Math.round(list.reduce((s, a) => s + (a.wellness ?? 0), 0) / total) : 0,
    bands,
    pillars: pillarAvg,
    pulledDown: ranked(pulled).slice(0, 12),
  };

  // 5. Report quality
  const reports = list.length
    ? await StdReport.find({ assessmentId: { $in: list.map((a) => a._id) } }, { checker: 1, promptVersion: 1, rulesVersion: 1, model: 1, provider: 1, usage: 1, status: 1, createdAt: 1 })
        .sort({ createdAt: -1 })
        .lean()
    : [];
  const failByRule = new Map<string, number>();
  const failByField = new Map<string, number>();
  type FailureLog = { rule: number; field: string; text: string; reason: string; match?: string; model?: string; at?: Date };
  const examples: FailureLog[] = [];
  const versions = new Map<string, number>();
  const hosts = new Map<string, number>();
  let withFailure = 0;
  let costUsd = 0;
  let costed = 0;
  for (const r of reports) {
    const via = r.provider ? ` via ${r.provider === "openrouter" ? "OpenRouter" : "Groq"}` : "";
    if (typeof r.usage?.costUsd === "number") {
      costUsd += r.usage.costUsd;
      costed++;
    }
    if (r.usage?.host) bump(hosts, r.usage.host);
    const fl = (r.checker?.failures ?? []) as FailureLog[];
    if (fl.length) withFailure++;
    for (const x of fl) {
      bump(failByRule, `Rule ${x.rule}`);
      bump(failByField, x.field.replace(/\.[A-Z]{3}-\d{2}/, ".*").replace(/pillars\.\w+/, "pillars.*"));
      // Newest first. Older logs have no model on the failure; the report's model is the same.
      if (examples.length < 25 && (x.text || x.field === "*")) examples.push({ ...x, model: `${x.model ?? r.model ?? "?"}${via}`, at: r.createdAt });
    }
    bump(versions, `rules v${r.rulesVersion ?? "?"} · prompt v${r.promptVersion ?? "?"} · ${r.model ?? "?"}${via}`);
  }
  const quality = {
    reports: reports.length,
    writing: reports.filter((r) => r.status === "writing").length,
    withFailure,
    passed: reports.filter((r) => r.checker?.result === "passed").length,
    allFallback: reports.filter((r) => r.checker?.result === "all_fallback").length,
    timeouts: reports.filter((r) => r.checker?.kind === "timeout").length,
    unreadable: reports.filter((r) => r.checker?.kind === "unreadable").length,
    errors: reports.filter((r) => r.checker?.kind === "error").length,
    noLlm: reports.filter((r) => r.checker?.kind === "no_llm").length,
    byRule: ranked(failByRule),
    byField: ranked(failByField).slice(0, 12),
    examples,
    versions: ranked(versions),
    hosts: ranked(hosts),
    /** US dollars reported by OpenRouter, and how many reports carried a cost. */
    costUsd,
    costed,
    avgMs: reports.length ? Math.round(reports.reduce((s, r) => s + (r.checker?.ms ?? 0), 0) / reports.length) : 0,
  };

  // 6. Delivery
  // Counted by the date of the message itself (a resend for an older
  // assessment still counts); the other filters pick whose messages.
  const people = assessmentQuery(f);
  delete people.createdAt;
  const narrowed = Object.keys(people).length > 0 || Boolean(f.prompt);
  const whose = !narrowed
    ? {}
    : {
        contactId: {
          $in: f.prompt ? [...new Set(list.map((a) => a.contactId))] : ((await StdAssessment.distinct("contactId", people)) as Types.ObjectId[]),
        },
      };
  const dels = await Delivery.aggregate<{ _id: { channel: string; status: string; resend: boolean }; n: number }>([
    { $match: { createdAt: { $gte: from, $lt: to }, ...whose } },
    { $group: { _id: { channel: "$channel", status: "$status", resend: "$resend" }, n: { $sum: 1 } } },
  ]);
  const bouncedRows = await Delivery.find({ channel: "email", status: "bounced", createdAt: { $gte: from, $lt: to }, ...whose }, { contactId: 1, error: 1, bouncedAt: 1, createdAt: 1 })
    .sort({ createdAt: -1 })
    .limit(25)
    .lean();
  const bouncedTo = new Map(
    (await Contact.find({ _id: { $in: bouncedRows.map((b) => b.contactId) } }, { email: 1 }).lean()).map((c) => [String(c._id), c.email]),
  );
  const bounceState = (await AppSetting.findById("bounces").lean())?.value as { lastCheck?: string } | undefined;
  const delivery = {
    bounces: bouncedRows.map((b) => ({ email: bouncedTo.get(String(b.contactId)) ?? "(deleted)", reason: b.error ?? "", at: b.bouncedAt ?? b.createdAt })),
    bounceCheckedAt: bounceState?.lastCheck ? new Date(bounceState.lastCheck) : null,
    rows: dels.map((d) => ({ channel: d._id.channel, status: d._id.status, resend: d._id.resend, n: d.n })),
    limitReached: dels.filter((d) => d._id.resend && d._id.channel === "email").reduce((s, d) => s + d.n, 0),
  };

  return { total, range: { from, to }, funnel, demand, cross, audience, scores, quality, delivery };
}

/**
 * Funnel step 7: Shopify orders that used the assessment discount code. The
 * read_orders scope covers the last 60 days, so older dates are clipped. Only
 * the date range applies: orders can't be matched to a source, company or age.
 */
async function purchases(f: Filters, from: Date, to: Date) {
  if (!shopifyConfigured()) return { status: "off" as const };
  const floor = new Date(Date.now() - 60 * DAY);
  const start = from < floor ? floor : from;
  const narrowed = Boolean(f.source || f.campaign || f.company || f.age || f.gender || f.rules || f.prompt);
  try {
    const n = await countOrders(`discount_code:${DISCOUNT.code} created_at:>='${start.toISOString()}' created_at:<'${to.toISOString()}'`);
    return { status: "ok" as const, n, clipped: from < floor, narrowed };
  } catch (err) {
    console.error("[shopify]", err instanceof Error ? err.message : err);
    return { status: "error" as const };
  }
}

/** Distinct UTM sources/campaigns, companies and versions for the filter menus. */
export async function filterOptions() {
  await connectDB();
  const [sources, campaigns, companies, rules, prompts] = await Promise.all([
    StdAssessment.distinct("utm.source"),
    StdAssessment.distinct("utm.campaign"),
    Company.find({}, { code: 1, name: 1 }).sort({ code: 1 }).lean(),
    StdAssessment.distinct("rulesVersion"),
    StdReport.distinct("promptVersion"),
  ]);
  return {
    sources: (sources as string[]).filter(Boolean),
    campaigns: (campaigns as string[]).filter(Boolean),
    companies: companies.map((c) => ({ code: c.code, name: c.name })),
    rules: (rules as number[]).filter(Boolean),
    prompts: (prompts as number[]).filter(Boolean),
  };
}

/** Panel 7: contacts, newest first, with consents and the latest report. */
export async function contacts(opts: { q?: string; page?: number; marketingOnly?: boolean; deletions?: boolean }) {
  await connectDB();
  const q: Record<string, unknown> = {};
  if (opts.q) {
    const re = new RegExp(opts.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    q.$or = [{ name: re }, { email: re }, { phone: re }];
  }
  if (opts.marketingOnly) q.marketing = true;
  if (opts.deletions) q["deletion.requestedAt"] = { $exists: true };
  const page = Math.max(1, opts.page ?? 1);
  const [rows, count] = await Promise.all([
    Contact.find(q)
      .sort(opts.deletions ? { "deletion.dueAt": 1 } : { lastSeen: -1 })
      .skip((page - 1) * 50)
      .limit(50)
      .lean(),
    Contact.countDocuments(q),
  ]);
  const ids = rows.map((r) => r._id);
  const [assessments, reports, consents] = await Promise.all([
    StdAssessment.aggregate<{ _id: Types.ObjectId; n: number; last: Date; wellness: number }>([
      { $match: { contactId: { $in: ids } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: "$contactId", n: { $sum: 1 }, last: { $first: "$createdAt" }, wellness: { $first: "$wellness" } } },
    ]),
    StdReport.aggregate<{ _id: Types.ObjectId; reportId: Types.ObjectId }>([
      { $match: { contactId: { $in: ids } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: "$contactId", reportId: { $first: "$_id" } } },
    ]),
    Consent.aggregate<{ _id: { c: Types.ObjectId; type: string }; given: boolean; notice: string; at: Date; source: string }>([
      { $match: { contactId: { $in: ids } } },
      { $sort: { at: -1 } },
      { $group: { _id: { c: "$contactId", type: "$type" }, given: { $first: "$given" }, notice: { $first: "$noticeVersion" }, at: { $first: "$at" }, source: { $first: "$source" } } },
    ]),
  ]);
  const cBy = new Map(consents.map((x) => [`${x._id.c}:${x._id.type}`, { given: x.given, notice: x.notice, at: x.at, source: x.source }]));
  const aBy = new Map(assessments.map((a) => [String(a._id), a]));
  const rBy = new Map(reports.map((r) => [String(r._id), r.reportId]));
  return {
    count,
    page,
    rows: rows.map((c) => ({
      id: String(c._id),
      name: c.name,
      phone: c.phone,
      email: c.email,
      marketing: Boolean(c.marketing),
      lastSeen: c.lastSeen,
      deletion: c.deletion,
      overdue: Boolean(c.deletion?.dueAt && !c.deletion?.doneAt && new Date(c.deletion.dueAt).getTime() < Date.now()),
      assessments: aBy.get(String(c._id))?.n ?? 0,
      wellness: aBy.get(String(c._id))?.wellness,
      reportId: rBy.get(String(c._id)) ? String(rBy.get(String(c._id))) : undefined,
      /** Latest consent record per type (notice version, when, where); undefined if none was recorded. */
      consent: { report: cBy.get(`${c._id}:report`), marketing: cBy.get(`${c._id}:marketing`) },
    })),
  };
}

/** Marketing export: contacts who gave tick 2 and haven't withdrawn it or asked for deletion. */
export async function marketingExport() {
  await connectDB();
  return Contact.find({ marketing: true, "deletion.requestedAt": { $exists: false } }, { name: 1, phone: 1, email: 1, lastSeen: 1 }).sort({ lastSeen: -1 }).lean();
}

/** Completes a deletion request: removes the contact's answers, reports, deliveries and consents, and anonymises the contact row. */
export async function completeDeletion(contactId: string) {
  await connectDB();
  const c = await Contact.findById(contactId);
  if (!c) return false;
  const assessments = await StdAssessment.find({ contactId: c._id }, { _id: 1 }).lean();
  await Promise.all([
    StdReport.deleteMany({ contactId: c._id }),
    Delivery.deleteMany({ contactId: c._id }),
    ConsultShare.deleteMany({ contactId: c._id }),
    Consent.deleteMany({ contactId: c._id }),
    StdAssessment.deleteMany({ _id: { $in: assessments.map((a) => a._id) } }),
  ]);
  c.name = "Deleted";
  c.phone = `deleted-${String(c._id)}`;
  c.email = `deleted-${String(c._id)}@deleted.invalid`;
  c.marketing = false;
  c.deletion = { ...(c.deletion ?? {}), requestedAt: c.deletion?.requestedAt ?? new Date(), doneAt: new Date() };
  await c.save();
  return true;
}

/** Panel 8: one row per company code. The dashboard's filters apply (no date = all time). */
export async function companies(f: Filters) {
  await connectDB();
  const filtered = f.company === "none" ? [] : (await loadAssessments(f)).filter((a) => a.company);
  const stats = new Map<string, { n: number; sum: number; priorities: string[][] }>();
  for (const a of filtered) {
    const s = stats.get(a.company!) ?? { n: 0, sum: 0, priorities: [] };
    s.n++;
    s.sum += a.wellness ?? 0;
    s.priorities.push(a.priorities ?? []);
    stats.set(a.company!, s);
  }
  const list = await Company.find(f.company && f.company !== "none" ? { code: f.company } : {}).sort({ code: 1 }).lean();
  const ev = eventQuery(f, filtered);
  const started =
    f.company === "none"
      ? []
      : await FunnelEvent.aggregate<{ _id: string; n: number }>([
          { $match: { ...ev, step: "start", company: f.company ? f.company : { $nin: [null, ""] } } },
          { $group: { _id: "$company", n: { $sum: 1 } } },
        ]);
  const stBy = new Map(started.map((s) => [s._id, s.n]));
  const codes = new Set([...list.map((c) => c.code), ...stats.keys()]);
  return [...codes].sort().map((code) => {
    const c = list.find((x) => x.code === code);
    const s = stats.get(code);
    const pri = new Map<string, number>();
    for (const p of s?.priorities ?? []) for (const x of p) bump(pri, x);
    return {
      code,
      name: c?.name ?? "(not registered)",
      registered: Boolean(c),
      hrEnabled: Boolean(c?.hrEnabled),
      hasLink: Boolean(c?.hrTokenHash),
      started: stBy.get(code) ?? 0,
      completed: s?.n ?? 0,
      avg: s ? Math.round(s.sum / s.n) : null,
      top: ranked(pri, (k) => AREA[k as AreaId]?.name ?? k).slice(0, 3),
    };
  });
}

/** The HR page's privacy rules (fixed in code). */
export const HR_MIN_COMPLETIONS = 5;
export const HR_MIN_ROW = 3;

/** Team actions by weakest pillar. DRAFT wording for the founders to approve. */
export const TEAM_ACTIONS: Record<string, string> = {
  nutrition: "A healthy-lunch week: fruit at desks and one protein-rich canteen option every day.",
  sleep: "A short sleep talk, and no work messages after 9 pm for a month.",
  stress: "A 15-minute guided breathing session once a week.",
  activity: "A team step challenge for 4 weeks.",
  digestion: "Water bottles at every desk and fibre-rich canteen options.",
  immunity: "A seasonal wellness check-up camp and a flu-season reminder.",
};

export async function hrView(code: string) {
  await connectDB();
  const list = (await StdAssessment.find({ company: code }, { wellness: 1, band: 1, scores: 1, priorities: 1, concerns: 1 }).lean()) as unknown as A[];
  const started = await FunnelEvent.distinct("sid", { step: "start", company: code });
  const n = list.length;
  if (n < HR_MIN_COMPLETIONS) return { ok: false as const, n, needed: HR_MIN_COMPLETIONS };
  const visible = (rows: Row[]) => rows.filter((r) => r.n >= HR_MIN_ROW);
  const bandsM = new Map<string, number>();
  const pri = new Map<string, number>();
  const con = new Map<string, number>();
  for (const a of list) {
    bump(bandsM, a.band);
    for (const x of a.priorities ?? []) bump(pri, x);
    for (const x of a.concerns ?? []) bump(con, x);
  }
  const pillars = PILLARS.map((p) => {
    const vals = list.map((a) => a.scores?.pillars?.find((x) => x.id === p.id)?.score).filter((v): v is number => typeof v === "number");
    return { id: p.id, name: p.name, avg: vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : 0 };
  });
  const weakest = [...pillars].sort((a, b) => a.avg - b.avg).slice(0, 2).map((p) => p.id);
  const actions = [...pillars]
    .sort((a, b) => a.avg - b.avg)
    .slice(0, 3)
    .map((p) => ({ pillar: p.name, action: TEAM_ACTIONS[p.id] }));
  return {
    ok: true as const,
    n,
    started: Math.max(started.length, n),
    avg: Math.round(list.reduce((s, a) => s + (a.wellness ?? 0), 0) / n),
    bands: visible(ranked(bandsM)),
    pillars,
    weakest,
    priorities: visible(ranked(pri, (k) => AREA[k as AreaId]?.name ?? k)).slice(0, 6),
    concerns: visible(ranked(con, (k) => CONCERN[k]?.label ?? k)).slice(0, 8),
    actions,
  };
}

/** Admin home: completions per day (IST) for the last `days` days, plus totals. No personal data. */
export async function homeSummary(days = 14) {
  await connectDB();
  const now = Date.now();
  const since = new Date(now - days * DAY);
  const ist = (d: Date) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const rows = await StdAssessment.aggregate<{ _id: string; n: number }>([
    { $match: { createdAt: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "+05:30" } }, n: { $sum: 1 } } },
  ]);
  const byDay = new Map(rows.map((r) => [r._id, r.n]));
  const daily = Array.from({ length: days }, (_, i) => {
    const day = ist(new Date(now - (days - 1 - i) * DAY));
    return { day, n: byDay.get(day) ?? 0 };
  });
  const [allTime, pendingDeletions, companies] = await Promise.all([
    StdAssessment.countDocuments({}),
    Contact.countDocuments({ "deletion.requestedAt": { $exists: true }, "deletion.doneAt": { $exists: false } }),
    Company.countDocuments({}),
  ]);
  return { daily, today: daily.at(-1)?.n ?? 0, week: daily.slice(-7).reduce((s, d) => s + d.n, 0), allTime, pendingDeletions, companies };
}

/**
 * One row per assessment for the results export: no name, phone, email or
 * free text, so it can be shared and analysed. Follows the dashboard filters.
 */
export async function resultsExport(f: Filters) {
  const list = await loadAssessments(f);
  const reports = list.length
    ? await StdReport.find({ assessmentId: { $in: list.map((a) => a._id) } }, { assessmentId: 1, viewedAt: 1, shopClickedAt: 1, checker: 1 }).lean()
    : [];
  const rep = new Map(reports.map((r) => [String(r.assessmentId), r]));
  const label = (opts: { id: string; label: string }[], id?: string) => opts.find((o) => o.id === id)?.label ?? id ?? "";
  const ist = (d: Date) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
  const header = [
    "completed_at_ist",
    "age_band",
    "gender",
    "diet",
    "bmi_band",
    "wellness_score",
    "wellness_band",
    ...PILLARS.map((p) => `${p.id}_score`),
    "priority_areas",
    "top_priorities",
    "concerns",
    "current_supplements",
    "safety_flags",
    "pregnant",
    "company",
    "utm_source",
    "utm_campaign",
    "rules_version",
    "report_written_by",
    "report_opened",
    "clicked_to_shop",
  ];
  const areaName = (k: string) => AREA[k as AreaId]?.name ?? k;
  const rows = list.map((a) => {
    const r = rep.get(String(a._id));
    const pill = new Map((a.scores?.pillars ?? []).map((p) => [p.id, p.score]));
    const written = r?.checker?.result === "passed" ? "AI" : r?.checker?.result === "all_fallback" ? "Templates" : r?.checker ? "AI, some lines from templates" : "";
    return [
      ist(a.createdAt),
      label(AGE_OPTIONS, a.ageBand),
      a.gender ?? "",
      a.diet ?? "",
      a.bmi?.band ?? "",
      a.wellness ?? "",
      a.band ?? "",
      ...PILLARS.map((p) => pill.get(p.id) ?? ""),
      (a.allAreas ?? []).map(areaName).join("; "),
      (a.priorities ?? []).map(areaName).join("; "),
      (a.concerns ?? []).map((c) => CONCERN[c]?.label ?? c).join("; "),
      (a.currentSupplements ?? []).map((s) => label(CURRENT_SUPPLEMENTS, s)).join("; "),
      a.safety?.count ?? 0,
      a.safety?.pregnant ? "yes" : "no",
      a.company ?? "",
      a.utm?.source ?? "",
      a.utm?.campaign ?? "",
      a.rulesVersion ?? "",
      written,
      r?.viewedAt ? "yes" : "no",
      r?.shopClickedAt ? "yes" : "no",
    ];
  });
  return { header, rows };
}
