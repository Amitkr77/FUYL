import { bmiAdvice, type AssessmentResult } from "@/engine";
import { concernGroups, concernIngredients, concernHeadline, isConcernReport, OTHER_UNMATCHED, TAKING_LABEL, EVIDENCE_LABEL, SECTION, shortName, splitTips, type ConcernGroup, type GroupTip } from "@/engine/concernReport";
import { showsOverallScore } from "@/engine/findings";
import { DISCLAIMER } from "@/kb/copy";

/**
 * The emailed report: a short version of the result page with a link back to
 * it. Table-based, inline-styled HTML for broad email-client support. Every
 * dynamic value is HTML-escaped.
 *
 * Reports with concerns follow the summary's four sections (health score →
 * foods & habits → common supplements → COMPLETE+ for your priorities).
 */

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const LEVEL: Record<string, string> = { high: "High match", moderate: "Moderate match", mild: "Mild match" };

export function buildReportEmail(input: {
  result: AssessmentResult;
  resultUrl: string;
  productUrl: string;
  productTitle: string;
  priceFrom: number;
}): { subject: string; html: string; text: string } {
  const { result, resultUrl, productUrl, productTitle } = input;
  const name = result.name ? esc(result.name) : "there";
  const subject = result.name ? `${result.name}, your FUYL wellness report is ready` : "Your FUYL wellness report is ready";
  if (isConcernReport(result)) return { subject, ...concernEmail(input, name) };

  const areas = result.areas
    .map(
      (a) => `
      <tr><td style="padding:18px 0;border-top:1px solid #dde8c8">
        <div style="font:600 17px/1.3 Inter,Helvetica,Arial,sans-serif;color:#12291f">${esc(a.name)}
          <span style="font:500 11px/1 Inter,Helvetica,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#558476;margin-left:8px">${LEVEL[a.level]}</span>
        </div>
        ${a.reasons.length ? `<div style="font:14px/1.6 Inter,Helvetica,Arial,sans-serif;color:#4a5a3a;margin-top:6px">${a.reasons.map(esc).join(" · ")}</div>` : ""}
        <div style="font:13px/1.7 Inter,Helvetica,Arial,sans-serif;color:#12291f;margin-top:8px"><strong>COMPLETE+ ingredients for you:</strong> ${a.ingredients
          .map((i) => esc(i.name + (i.dose ? ` (${i.dose})` : "")))
          .join(", ")}</div>
      </td></tr>`,
    )
    .join("");

  const findings = result.findings
    ? `<tr><td style="padding:18px 20px;background:#eef4e4;border-radius:14px">
        <div style="font:500 11px/1 Inter,Helvetica,Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#3f6b5e">Summary of your findings</div>
        <div style="font:600 17px/1.4 Inter,Helvetica,Arial,sans-serif;color:#12291f;margin-top:10px">${esc(result.findings.headline)}</div>
        ${result.showProduct ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px"><tr>${[
          ...(result.gaps
            ? [
                [String(result.gaps.items.length), result.gaps.items.length === 1 ? "gap in your meals" : "gaps in your meals"],
                [`${result.gaps.items.filter((g) => (g.status ?? (g.totalPct >= 100 ? "covered" : "partly")) === "covered").length}/${result.gaps.items.length}`, "filled by one serve"],
              ]
            : showsOverallScore(result.wellness)
              ? [[`${result.wellness!.score}/100`, `wellness score · ${result.wellness!.label}`]]
              : []),
          [String(result.areas.length), result.areas.length === 1 ? "focus area" : "focus areas"],
        ]
          .map(([n, l]) => `<td style="padding:8px 14px 8px 0;vertical-align:top"><div style="font:700 22px/1 Inter,Helvetica,Arial,sans-serif;color:#12291f">${esc(n)}</div><div style="font:12px/1.4 Inter,Helvetica,Arial,sans-serif;color:#4a5a3a;margin-top:4px">${esc(l)}</div></td>`)
          .join("")}</tr></table>` : ""}
        <ul style="margin:10px 0 0;padding-left:18px;font:14px/1.6 Inter,Helvetica,Arial,sans-serif;color:#12291f">${result.findings.points.map((p) => `<li style="margin-top:4px">${esc(p.text)}</li>`).join("")}</ul>
      </td></tr><tr><td style="height:12px"></td></tr>`
    : "";

  const safety = result.safety.notes.length
    ? `<tr><td style="padding:16px 18px;background:#fff7ef;border-radius:12px;font:14px/1.6 Inter,Helvetica,Arial,sans-serif;color:#5a3a1a">
        <strong>Before you start</strong><br>${result.safety.notes.map((n) => `${esc(n.title)} — ${esc(n.message)}`).join("<br><br>")}
      </td></tr><tr><td style="height:20px"></td></tr>`
    : "";

  // The report is the point of the email; the product is one quiet line, not a sales button.
  const cta = result.showProduct
    ? `<tr><td align="center" style="font:13px/1.6 Inter,Helvetica,Arial,sans-serif;color:#4a5a3a;padding:14px 0 4px">
        Curious about ${esc(productTitle)}? <a href="${esc(productUrl)}" style="color:#3f6b5e">Learn more on fuyl.in</a>
      </td></tr>`
    : "";

  const html = `<!doctype html><html><body style="margin:0;background:#f6f9f1">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f9f1;padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;padding:32px 28px">
        <tr><td style="font:500 11px/1 Inter,Helvetica,Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#558476">FUYL · Wellness report</td></tr>
        <tr><td style="font:700 28px/1.2 Inter,Helvetica,Arial,sans-serif;letter-spacing:-0.5px;color:#12291f;padding-top:14px">Hi ${name}, here's your match.</td></tr>
        <tr><td style="height:18px"></td></tr>
        ${findings}
        <tr><td style="font:15px/1.6 Inter,Helvetica,Arial,sans-serif;color:#4a5a3a;padding-top:6px">Your focus areas — and the COMPLETE+ ingredients that support each one:</td></tr>
        <tr><td style="height:4px"></td></tr>
        ${areas}
        <tr><td style="height:16px"></td></tr>
        ${safety}
        <tr><td align="center" style="padding:26px 0 6px"><a href="${esc(resultUrl)}" style="display:inline-block;background:#12291f;color:#ffffff;text-decoration:none;font:600 15px/1 Inter,Helvetica,Arial,sans-serif;padding:16px 28px;border-radius:999px">View your full report</a></td></tr>
        ${cta}
        <tr><td style="font:11px/1.6 Inter,Helvetica,Arial,sans-serif;color:#7a8a6a;padding-top:28px;border-top:1px solid #dde8c8">${esc(DISCLAIMER)}</td></tr>
      </table>
    </td></tr>
  </table></body></html>`;

  const text = [
    `Hi ${result.name ?? "there"}, here's your FUYL match.`,
    "",
    ...(result.findings ? ["SUMMARY OF YOUR FINDINGS", result.findings.headline, ...result.findings.points.map((p) => `  • ${p.text}`), ""] : []),
    ...result.areas.flatMap((a) => [
      `${a.name} — ${LEVEL[a.level]}`,
      ...a.reasons.map((r) => `  • ${r}`),
      `  COMPLETE+ ingredients: ${a.ingredients.map((i) => i.name + (i.dose ? ` (${i.dose})` : "")).join(", ")}`,
      "",
    ]),
    ...(result.safety.notes.length ? ["Before you start:", ...result.safety.notes.map((n) => `  • ${n.title} — ${n.message}`), ""] : []),
    `Full report: ${resultUrl}`,
    ...(result.showProduct ? [`Curious about ${productTitle}? ${productUrl}`] : []),
    "",
    DISCLAIMER,
  ].join("\n");

  return { subject, html, text };
}

// ─── Concern-based report ────────────────────────────────────────────────────

const F = "Inter,Helvetica,Arial,sans-serif";
const sectionHead = (n: number, title: string, intro?: string) => `
  <tr><td style="padding-top:26px">
    <div style="font:700 18px/1.3 ${F};color:#12291f"><span style="display:inline-block;width:22px;height:22px;border-radius:11px;background:#12291f;color:#fff;font:700 11px/22px ${F};text-align:center;margin-right:8px">${n}</span>${esc(title)}</div>
    ${intro ? `<div style="font:13px/1.6 ${F};color:#4a5a3a;margin-top:6px">${esc(intro)}</div>` : ""}
  </td></tr>`;

function concernEmail(
  input: { result: AssessmentResult; resultUrl: string; productUrl: string; productTitle: string },
  name: string,
): { html: string; text: string } {
  const { result, resultUrl, productUrl, productTitle } = input;
  const concerns = result.concerns ?? [];
  const items = concernIngredients(concerns);
  const groups = concernGroups(concerns);
  const forTag = (f?: string[]) => (f ? ` (for ${f.join(" & ").toLowerCase()})` : "");
  // Shared tips first, then "For <concern>: …" for each concern's own.
  const tipsHtml = (ts: GroupTip[]) => {
    const { shared, byConcern } = splitTips(ts);
    return [shared.map(esc).join(" · "), ...byConcern.map((g) => `<span style="color:#558476">For ${esc(g.label.toLowerCase())}:</span> ${g.tips.map(esc).join(" · ")}`)].filter(Boolean).join("<br>");
  };
  const tipsText = (ts: GroupTip[]) => {
    const { shared, byConcern } = splitTips(ts);
    return [shared.join(" · "), ...byConcern.map((g) => `For ${g.label.toLowerCase()}: ${g.tips.join(" · ")}`)].filter(Boolean).join(" | ");
  };
  const groupConcerns = (g: ConcernGroup) => g.concerns.map((c) => (c.detail ? `${c.title} (${c.detail})` : c.title)).join(" · ");
  const advice = result.body ? (result.body.advice ?? bmiAdvice(result.body.category)) : [];
  const showProduct = result.showProduct && items.length > 0;
  const w = result.wellness;

  const score = w
    ? `${sectionHead(1, SECTION.score.title)}
  <tr><td style="padding-top:10px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef4e4;border-radius:14px"><tr>
      <td style="padding:16px 18px;vertical-align:top;width:110px"><div style="font:700 34px/1 ${F};color:#12291f">${w.score}</div><div style="font:12px/1.4 ${F};color:#4a5a3a;margin-top:4px">out of 100 · ${esc(w.label)}</div></td>
      <td style="padding:16px 18px 16px 0;font:13px/1.7 ${F};color:#12291f">${w.pillars.map((p) => `${esc(p.name)} <strong>${p.score}</strong>`).join(" &nbsp;·&nbsp; ")}${
        result.body ? `<div style="color:#4a5a3a;margin-top:6px">BMI ${result.body.bmi.toFixed(1)} · ${esc(result.body.label)} (healthy weight for your height: about ${result.body.healthyRange[0]}–${result.body.healthyRange[1]} kg)</div><div style="margin-top:6px"><strong>What to do:</strong> ${advice.map(esc).join(" ")}</div>` : ""
      }</td>
    </tr></table>
  </td></tr>`
    : "";

  const helps = `${sectionHead(2, SECTION.helps.title)}${groups
    .map(
      (g) => `
  <tr><td style="padding:14px 0 0">
    <div style="font:500 10px/1 ${F};letter-spacing:.12em;text-transform:uppercase;color:#558476">${g.fromOther ? "From what you told us" : "Your priority"}</div>
    <div style="font:600 16px/1.3 ${F};color:#12291f;margin-top:4px">${esc(g.areaName)}</div>
    <div style="font:12px/1.5 ${F};color:#4a5a3a;margin-top:2px">${esc(groupConcerns(g))}</div>
    <div style="font:13px/1.6 ${F};color:#12291f;margin-top:6px"><strong>Foods:</strong> ${tipsHtml(g.foods)}</div>
    <div style="font:13px/1.6 ${F};color:#12291f;margin-top:4px"><strong>Habits:</strong> ${tipsHtml(g.habits)}</div>
    ${g.doctorNotes.map((t) => `<div style="font:12px/1.5 ${F};color:#8a4a1a;margin-top:4px">${esc(t)}</div>`).join("")}
  </td></tr>`,
    )
    .join("")}${
    result.otherGoal && !result.otherGoal.matched
      ? `
  <tr><td style="padding:14px 0 0">
    <div style="font:500 10px/1 ${F};letter-spacing:.12em;text-transform:uppercase;color:#558476">You also mentioned</div>
    <div style="font:600 16px/1.3 ${F};color:#12291f;margin-top:4px">“${esc(result.otherGoal.text)}”</div>
    <div style="font:13px/1.6 ${F};color:#4a5a3a;margin-top:6px">${esc(OTHER_UNMATCHED)}</div>
  </td></tr>`
      : ""
  }`;

  const supplements = !concerns.length ? "" : `${sectionHead(3, SECTION.supplements.title, SECTION.supplements.intro)}${groups
    .map(
      (g) => `
  <tr><td style="padding:12px 0 0;font:13px/1.7 ${F};color:#12291f">
    <strong>${esc(g.areaName)}:</strong> ${g.supplements.map((sp) => `${esc(sp.name)} <span style="color:#558476">(${esc(EVIDENCE_LABEL[sp.evidence].toLowerCase())}${sp.for ? ` · for ${esc(sp.for.join(" & ").toLowerCase())}` : ""}${sp.taking ? ` · ${esc(TAKING_LABEL.toLowerCase())}` : ""})</span>`).join(", ")}
  </td></tr>`,
    )
    .join("")}`;

  const complete = showProduct
    ? `${sectionHead(4, SECTION.complete.title, SECTION.complete.intro(items.length))}${groups
        .map(
          (g) => `
  <tr><td style="padding-top:10px;font:13px/1.7 ${F};color:#12291f"><strong>${esc(g.areaName)}</strong>${g.concerns.map((c) => `<br>${esc(c.title)}: <span style="color:#3f6b5e">${c.ingredients.map((i) => esc(shortName(i.name))).join(", ")}</span>`).join("")}</td></tr>`,
        )
        .join("")}
  <tr><td style="font:13px/1.6 ${F};color:#4a5a3a;padding-top:8px">Curious about ${esc(productTitle)}? <a href="${esc(productUrl)}" style="color:#3f6b5e">Learn more on fuyl.in</a></td></tr>`
    : "";

  const safety = result.safety.notes.length
    ? `<tr><td style="height:20px"></td></tr><tr><td style="padding:16px 18px;background:#fff7ef;border-radius:12px;font:14px/1.6 ${F};color:#5a3a1a">
        <strong>Before you start</strong><br>${result.safety.notes.map((n) => `${esc(n.title)} — ${esc(n.message)}`).join("<br><br>")}
      </td></tr>`
    : "";

  const html = `<!doctype html><html><body style="margin:0;background:#f6f9f1">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f9f1;padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;padding:32px 28px">
        <tr><td style="font:500 11px/1 ${F};letter-spacing:.2em;text-transform:uppercase;color:#558476">FUYL · Wellness report</td></tr>
        <tr><td style="font:700 28px/1.2 ${F};letter-spacing:-0.5px;color:#12291f;padding-top:14px">Hi ${name}, your report is ready.</td></tr>
        <tr><td style="font:16px/1.5 ${F};color:#12291f;padding-top:12px">${esc(concernHeadline(result))}</td></tr>
        ${safety}
        ${score}
        ${helps}
        ${supplements}
        ${complete}
        <tr><td align="center" style="padding:28px 0 6px"><a href="${esc(resultUrl)}" style="display:inline-block;background:#12291f;color:#ffffff;text-decoration:none;font:600 15px/1 ${F};padding:16px 28px;border-radius:999px">View your full report</a></td></tr>
        <tr><td style="font:11px/1.6 ${F};color:#7a8a6a;padding-top:28px;border-top:1px solid #dde8c8">${esc(DISCLAIMER)}</td></tr>
      </table>
    </td></tr>
  </table></body></html>`;

  const text = [
    `Hi ${result.name ?? "there"}, your FUYL report is ready.`,
    "",
    concernHeadline(result),
    "",
    ...(result.safety.notes.length ? ["BEFORE YOU START", ...result.safety.notes.map((n) => `  • ${n.title} — ${n.message}`), ""] : []),
    ...(w
      ? [`1. ${SECTION.score.title.toUpperCase()}: ${w.score}/100 (${w.label})`, `  ${w.pillars.map((p) => `${p.name} ${p.score}`).join(" · ")}`, ...(result.body ? [`  BMI ${result.body.bmi.toFixed(1)} · ${result.body.label}`, ...advice.map((t) => `  • ${t}`)] : []), ""]
      : []),
    `2. ${SECTION.helps.title.toUpperCase()}`,
    ...(result.otherGoal && !result.otherGoal.matched ? [`  You also mentioned: “${result.otherGoal.text}”`, `    ${OTHER_UNMATCHED}`] : []),
    ...groups.flatMap((g) => [`  ${g.areaName} — ${groupConcerns(g)}`, `    Foods: ${tipsText(g.foods)}`, `    Habits: ${tipsText(g.habits)}`, ...g.doctorNotes.map((t) => `    ${t}`)]),
    "",
    ...(concerns.length ? [`3. ${SECTION.supplements.title.toUpperCase()}`, `  ${SECTION.supplements.intro}`] : []),
    ...groups.map((g) => `  ${g.areaName}: ${g.supplements.map((sp) => `${sp.name} (${EVIDENCE_LABEL[sp.evidence].toLowerCase()}${sp.for ? ` · for ${sp.for.join(" & ").toLowerCase()}` : ""}${sp.taking ? ` · ${TAKING_LABEL.toLowerCase()}` : ""})`).join(", ")}`),
    "",
    ...(showProduct
      ? [`4. ${SECTION.complete.title.toUpperCase()}`, ...groups.flatMap((g) => [`  ${g.areaName}`, ...g.concerns.map((c) => `    ${c.title}: ${c.ingredients.map((i) => shortName(i.name)).join(", ")}`)]), `  Curious about ${productTitle}? ${productUrl}`, ""]
      : []),
    `Full report: ${resultUrl}`,
    "",
    DISCLAIMER,
  ].join("\n");

  return { html, text };
}
