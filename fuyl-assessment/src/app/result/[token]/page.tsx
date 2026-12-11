import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Download, Info, Leaf, Mail, Phone, ShieldCheck, Sparkles } from "lucide-react";
import type { AssessmentResult, ResultArea, SafetyNote } from "@/engine";
import { showsOverallScore, withoutGaps } from "@/engine/findings";
import { Reveal } from "@/components/motion/Reveal";
import { Stagger, StaggerItem, WordReveal } from "@/components/result/Motion";
import { AlsoNoted, FindingsCard, WhyThis, nutrientNote, type FindingStats } from "@/components/result/ReportSections";
import { ReportChapterBar, ReportSidebar, type Chapter } from "@/components/result/ReportNav";
import { FormulaBars } from "@/components/result/charts/FormulaBars";
import { NutrientExplorer } from "@/components/result/charts/NutrientExplorer";
import { WellnessScore } from "@/components/result/charts/WellnessScore";
import { BmiCard } from "@/components/result/charts/BmiCard";
import { CommonIngredients, FocusAreaTiles, KpiStrip, LevelChip, MatchLegend } from "@/components/result/SummaryBlocks";
import { MarkSeen } from "@/components/result/MarkSeen";
import { GapReport } from "@/components/result/GapReport";
import { ProductBlock } from "@/components/result/ProductBlock";
import { CompleteForConcerns, SupplementsPeopleUse, WhatHelps } from "@/components/result/ConcernReport";
import { concernHeadline, isConcernReport } from "@/engine/concernReport";
import { cookies } from "next/headers";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { SmoothScroll } from "@/components/motion/SmoothScroll";
import { connectDB } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { maskEmail } from "@/lib/email";
import { getKnowledgeBase, getProduct } from "@/lib/kb";
import { Submission } from "@/models/assessment";
import { DISCLAIMER, SUPPORT } from "@/kb/copy";

export const metadata: Metadata = { title: "Your report", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

async function loadResult(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  await connectDB();
  return Submission.findOne({ tokenHash: sha256(token) }, { result: 1, product: 1, email: 1, email_status: 1, createdAt: 1 }).lean();
}

/**
 * The report answers one question first: what's missing, and how COMPLETE+
 * fills it. The summary reads top-down — takeaway → wellbeing → your gaps →
 * focus areas (+ common ingredients) → also noticed → safety → COMPLETE+ → what next. "View detailed
 * report" (?view=detailed) opens the same story as chapters with a sticky
 * sidebar (desktop) or chapter bar (phones), plus every nutrient, the formula
 * and all answers. The product is described once, after the safety check.
 */
export default async function ResultPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ view?: string }> }) {
  const { token } = await params;
  const detailed = (await searchParams).view === "detailed";
  const doc = await loadResult(token);
  if (!doc) notFound();

  // Live price/image from the latest fuyl.in sync (getProduct falls back safely).
  const [product, kb] = await Promise.all([getProduct(), getKnowledgeBase()]);
  // The gaps section can be switched off in Settings — also for reports made before.
  const result = kb.settings.showGaps === false ? withoutGaps(doc.result as AssessmentResult) : (doc.result as AssessmentResult);
  const name = result.name;
  const created = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date(doc.createdAt as Date));
  const checks = result.safety.notes.filter((n) => n.level === "consult" || n.level === "caution");
  const gaps = result.showProduct ? result.gaps : undefined;
  const showScore = showsOverallScore(result.wellness);
  const primary = result.nutrients?.primary ?? "india";
  const stats: FindingStats = {
    areas: result.areas.length,
    ...(gaps ? { gaps: { count: gaps.items.length, filled: gaps.items.filter((g) => (g.status ?? (g.totalPct >= 100 ? "covered" : "partly")) === "covered").length } } : {}),
    safety: { level: result.safety.level, checks: checks.length },
  };
  const hasWellbeing = Boolean(result.wellness || result.body);
  const chapters: Chapter[] = [
    { id: "summary", label: "Summary" },
    ...(hasWellbeing ? [{ id: "wellbeing", label: "Your wellbeing" }] : []),
    ...(gaps ? [{ id: "gaps", label: "Your gaps" }] : []),
    ...(result.areas.length ? [{ id: "areas", label: "Your focus areas" }] : []),
    ...(result.showProduct && result.nutrients ? [{ id: "nutrition", label: "All vitamins & minerals" }] : []),
    { id: "next", label: "Safety & next steps" },
  ];
  const chapterNo = (id: string) => chapters.findIndex((c) => c.id === id) + 1;
  const pdfHref = `/result/${token}/pdf`;
  const detailHref = `/result/${token}?view=detailed`;
  const goHref = `/go/${token}`;
  const emailNote =
    doc.email_status === "sent"
      ? `A copy of this report has been sent to ${maskEmail(doc.email)}.`
      : "We couldn’t email you a copy this time — bookmark this page or download the PDF to keep your report.";

  const safetyBanner = (href: string) =>
    checks.length > 0 && (
      <Reveal className="mt-6">
        <a href={href} className="flex items-start gap-3 rounded-2xl border border-ember/30 bg-[#fff6ee]/90 p-4 text-sm text-forest hover:bg-[#fff1e4]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ember-deep" aria-hidden />
          <span>
            <strong className="font-medium">Before you start anything new:</strong> {checks.length === 1 ? "one thing" : `${checks.length} things`} to check with your doctor.{" "}
            <span className="text-teal-deep underline underline-offset-4">See the safety notes</span>
          </span>
        </a>
      </Reveal>
    );

  const productOrDoctor = result.showProduct ? (
    <ProductBlock product={product} areas={result.areas} ingredientCount={result.coverage.ingredientCount} safetyLevel={result.safety.level} goHref={goHref} />
  ) : (
    <div className="glass-strong rounded-[var(--radius-glass)] p-6 sm:p-8">
      <h2 className="font-display text-2xl text-forest">Please speak to your doctor first</h2>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">Based on your answers we can&rsquo;t recommend COMPLETE+ right now. Your doctor can advise on the right nutrition for you.</p>
    </div>
  );

  // The current assessment: the 4-section summary (health score → what helps →
  // supplements people use → COMPLETE+). Older reports keep the layout below.
  if (!detailed && isConcernReport(result)) {
    const seenCookie = `fuyl_rv_${token.slice(0, 16).replace(/[^A-Za-z0-9_-]/g, "")}`;
    const firstView = !(await cookies()).get(seenCookie);
    const concerns = result.concerns ?? [];
    const takeaway = concernHeadline(result);
    return (
      <>
        <SmoothScroll />
        {firstView && <MarkSeen cookie={seenCookie} />}
        <SiteHeader>
          <RetakeButton />
        </SiteHeader>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-20 pt-4 sm:px-6 sm:pt-8">
          <Reveal>
            <p className="text-xs font-medium uppercase tracking-[0.22em] text-teal-deep">Your FUYL wellness report · {created}</p>
          </Reveal>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <WordReveal text={name ? `Made for ${name}` : "Made for you"} accent={name ?? "you"} className="text-balance font-display text-4xl leading-[1.05] text-forest sm:text-6xl" />
            <div className="flex w-full flex-wrap gap-2 sm:w-auto print:hidden">
              <a href={pdfHref} download className="glass inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium text-forest hover:bg-white/80 sm:flex-none sm:px-5">
                <Download className="h-4 w-4 text-teal-deep" aria-hidden /> Download PDF
              </a>
              <Link href={detailHref} className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-forest px-4 text-sm font-medium text-white hover:bg-forest-soft sm:flex-none sm:px-5">
                View detailed report <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
          <Reveal>
            <p className="mt-4 max-w-3xl text-balance text-xl leading-snug text-forest sm:text-2xl">{takeaway}</p>
          </Reveal>
          {safetyBanner("#safety")}
          <div className="mt-8">
            <KpiStrip result={result} showScore={showScore} reveal={firstView} focus={{ count: new Set(concerns.map((c) => c.area)).size, href: "#what-helps" }} />
          </div>

          <div className="mt-12 space-y-16">
            {/* 1 · Overall health score + BMI */}
            {(result.wellness || result.body) && (
              <section id="wellbeing" aria-labelledby="score-heading" className="scroll-mt-24 space-y-6">
                <div>
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-forest text-sm font-semibold text-white" aria-hidden>
                      1
                    </span>
                    <h2 id="score-heading" className="font-display text-2xl text-forest sm:text-3xl">
                      Your overall health score
                    </h2>
                  </div>
                  <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
                    Built from your answers on nutrition, sleep, stress, activity, digestion and immunity. Higher is better — it&rsquo;s a guide, not a medical test.
                  </p>
                </div>
                {result.wellness && (
                  <Reveal>
                    <WellnessScore wellness={result.wellness} reveal={firstView} showScore={showScore} />
                  </Reveal>
                )}
                {result.body && (
                  <Reveal>
                    <BmiCard body={result.body} advice />
                  </Reveal>
                )}
              </section>
            )}

            {/* 2 · What helps */}
            <Reveal>
              <WhatHelps concerns={concerns} otherGoal={result.otherGoal} />
            </Reveal>

            {/* 3 · Supplements people use */}
            {concerns.length > 0 && (
              <Reveal>
                <SupplementsPeopleUse concerns={concerns} />
              </Reveal>
            )}

            {/* Safety comes before the product */}
            {result.safety.notes.length > 0 && (
              <section id="safety" aria-labelledby="safety-heading" className="scroll-mt-24">
                <h2 id="safety-heading" className="sr-only">
                  Safety
                </h2>
                <Reveal>
                  <SafetyCard level={result.safety.level} notes={result.safety.notes} />
                </Reveal>
              </section>
            )}

            {/* 4 · COMPLETE+ for your priorities */}
            <Reveal>
              {!result.showProduct ? (
                productOrDoctor
              ) : concerns.length > 0 ? (
                <CompleteForConcerns concerns={concerns} product={product} goHref={goHref} safetyLevel={result.safety.level} />
              ) : null}
            </Reveal>

            <Reveal>
              <NextSteps name={name} pdfHref={pdfHref} detailHref={detailHref} emailNote={emailNote} />
            </Reveal>
          </div>

          <Reveal className="mt-10 text-center">
            <p className="mx-auto max-w-2xl text-xs leading-relaxed text-muted">{DISCLAIMER}</p>
          </Reveal>
        </main>
      </>
    );
  }

  if (!detailed) {
    // The reveal plays on the first view of this report only (a small cookie remembers it).
    const seenCookie = `fuyl_rv_${token.slice(0, 16).replace(/[^A-Za-z0-9_-]/g, "")}`;
    const firstView = !(await cookies()).get(seenCookie);
    return (
      <>
        <SmoothScroll />
        {firstView && <MarkSeen cookie={seenCookie} />}
        <SiteHeader>
          <RetakeButton />
        </SiteHeader>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-20 pt-4 sm:px-6 sm:pt-8">
          {/* ── Takeaway ── */}
          <Reveal>
            <p className="text-xs font-medium uppercase tracking-[0.22em] text-teal-deep">Your FUYL wellness report · {created}</p>
          </Reveal>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <WordReveal text={name ? `Made for ${name}` : "Made for you"} accent={name ?? "you"} className="text-balance font-display text-4xl leading-[1.05] text-forest sm:text-6xl" />
            <div className="flex w-full flex-wrap gap-2 sm:w-auto print:hidden">
              <a href={pdfHref} download className="glass inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium text-forest hover:bg-white/80 sm:flex-none sm:px-5">
                <Download className="h-4 w-4 text-teal-deep" aria-hidden /> Download PDF
              </a>
              <Link href={detailHref} className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-forest px-4 text-sm font-medium text-white hover:bg-forest-soft sm:flex-none sm:px-5">
                View detailed report <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
          {result.findings?.headline && (
            <Reveal>
              <p className="mt-4 max-w-3xl text-balance text-xl leading-snug text-forest sm:text-2xl">{result.findings.headline}</p>
            </Reveal>
          )}
          <h2 id="summary-heading" className="sr-only">
            Summary
          </h2>
          {safetyBanner("#safety")}
          <Reveal className="mt-6">
            <KpiStrip result={result} showScore={showScore} reveal={firstView} />
          </Reveal>

          <div className="mt-12 space-y-14">
            {/* ── Wellbeing ── */}
            {hasWellbeing && (
              <section id="wellbeing" aria-labelledby="wellbeing-heading" className="scroll-mt-24 space-y-6">
                <h2 id="wellbeing-heading" className="font-display text-2xl text-forest sm:text-3xl">
                  Your wellbeing
                </h2>
                {result.wellness && (
                  <Reveal>
                    <WellnessScore wellness={result.wellness} reveal={firstView} showScore={showScore} />
                  </Reveal>
                )}
                {result.body && (
                  <Reveal>
                    <BmiCard body={result.body} />
                  </Reveal>
                )}
              </section>
            )}

            {/* ── What's missing, and how COMPLETE+ fills it ── */}
            {gaps && (
              <Reveal>
                <GapReport gaps={gaps} id="gaps" />
              </Reveal>
            )}

            {/* ── Focus areas ── */}
            {result.areas.length > 0 && (
              <section id="areas" aria-labelledby="top-areas-heading" className="scroll-mt-24">
                <h2 id="top-areas-heading" className="font-display text-2xl text-forest sm:text-3xl">
                  Your focus areas
                </h2>
                <div className="mt-2">
                  <MatchLegend />
                </div>
                <Reveal className="mt-4">
                  <FocusAreaTiles areas={result.areas} nutrients={result.nutrients?.rows} primary={primary} />
                </Reveal>
                {result.showProduct && result.commonIngredients && (
                  <Reveal className="mt-4">
                    <CommonIngredients items={result.commonIngredients} nutrients={result.nutrients?.rows} primary={primary} />
                  </Reveal>
                )}
              </section>
            )}

            {result.alsoNoted && result.alsoNoted.length > 0 && (
              <Reveal>
                <AlsoNoted items={result.alsoNoted} />
              </Reveal>
            )}

            {/* ── Safety, then the product (never the other way round) ── */}
            <section id="safety" aria-labelledby="safety-heading" className="scroll-mt-24">
              <h2 id="safety-heading" className="sr-only">
                Safety
              </h2>
              <Reveal>
                {result.safety.notes.length > 0 ? (
                  <SafetyCard level={result.safety.level} notes={result.safety.notes} />
                ) : (
                  <div className="glass flex items-center gap-3 rounded-[var(--radius-glass)] p-5">
                    <ShieldCheck className="h-6 w-6 shrink-0 text-teal-deep" aria-hidden />
                    <p className="text-sm text-forest">
                      <strong className="font-medium">No safety concerns</strong> came up in your answers. If your health or medicines change, take the assessment again.
                    </p>
                  </div>
                )}
              </Reveal>
            </section>

            <Reveal>{productOrDoctor}</Reveal>

            <Reveal>
              <NextSteps name={name} pdfHref={pdfHref} detailHref={detailHref} emailNote={emailNote} />
            </Reveal>
          </div>

          <Reveal className="mt-10 text-center">
            <p className="mx-auto max-w-2xl text-xs leading-relaxed text-muted">{DISCLAIMER}</p>
          </Reveal>
        </main>
      </>
    );
  }

  return (
    <>
      <SmoothScroll />
      <SiteHeader wide>
        <RetakeButton />
      </SiteHeader>

      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-20 pt-4 sm:pt-8 lg:px-8">
        <ReportChapterBar chapters={chapters} pdfHref={pdfHref} />
        <div className="grid gap-8 lg:grid-cols-[272px_minmax(0,1fr)] xl:gap-10">
          <ReportSidebar
            name={name}
            date={created}
            topAreas={result.areas.slice(0, 4).map((a) => ({ name: a.name, level: a.level }))}
            wellness={showScore && result.wellness ? { score: result.wellness.score, label: result.wellness.label } : undefined}
            chapters={chapters}
            pdfHref={pdfHref}
          />

          <div className="min-w-0 space-y-20">
            {/* ── Summary ── */}
            <section id="summary" aria-labelledby="summary-heading" className="scroll-mt-24">
              <Link href={`/result/${token}`} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-teal-deep underline-offset-4 hover:underline print:hidden">
                <ArrowLeft className="h-4 w-4" aria-hidden /> Back to summary
              </Link>
              <Reveal>
                <p className="text-xs font-medium uppercase tracking-[0.22em] text-teal-deep">Your FUYL wellness report · {created}</p>
              </Reveal>
              <WordReveal text={name ? `Made for ${name}` : "Made for you"} accent={name ?? "you"} className="mt-3 text-balance font-display text-4xl leading-[1.05] text-forest sm:text-6xl" />
              <h2 id="summary-heading" className="sr-only">
                Summary
              </h2>
              {safetyBanner("#next")}
              {result.findings && (
                <Reveal className="mt-6">
                  <FindingsCard findings={result.findings} stats={result.showProduct ? stats : undefined} />
                </Reveal>
              )}
            </section>

            {/* ── Wellbeing ── */}
            {hasWellbeing && (
              <section id="wellbeing" aria-labelledby="wellbeing-chapter" className="scroll-mt-24">
                <ChapterHeading n={chapterNo("wellbeing")} id="wellbeing-chapter" title="Your wellbeing" />
                {result.wellness && (
                  <Reveal className="mt-8">
                    <WellnessScore wellness={result.wellness} showScore={showScore} />
                  </Reveal>
                )}
                {result.body && (
                  <Reveal className="mt-6">
                    <BmiCard body={result.body} />
                  </Reveal>
                )}
              </section>
            )}

            {/* ── Your gaps ── */}
            {gaps && (
              <section id="gaps" aria-labelledby="gaps-chapter" className="scroll-mt-24">
                <ChapterHeading n={chapterNo("gaps")} id="gaps-chapter" title="Your gaps & how COMPLETE+ fills them" />
                <Reveal className="mt-6">
                  <GapReport gaps={gaps} title={false} />
                </Reveal>
              </section>
            )}

            {/* ── Focus areas ── */}
            {result.areas.length > 0 && (
              <section id="areas" aria-labelledby="areas-heading" className="scroll-mt-24">
                <ChapterHeading n={chapterNo("areas")} id="areas-heading" title="Your focus areas" />
                <div className="mt-3 max-w-3xl">
                  <MatchLegend />
                </div>
                <div className="@container mt-8 space-y-6">
                  {result.areas.map((area, i) => (
                    <Reveal key={area.key} delay={0.05}>
                      <AreaCard area={area} index={i} nutrients={result.nutrients?.rows} primary={primary} summary={result.summary} />
                    </Reveal>
                  ))}
                  {result.showProduct && result.commonIngredients && (
                    <Reveal>
                      <CommonIngredients items={result.commonIngredients} nutrients={result.nutrients?.rows} primary={primary} />
                    </Reveal>
                  )}
                  {result.alsoNoted && result.alsoNoted.length > 0 && (
                    <Reveal>
                      <AlsoNoted items={result.alsoNoted} />
                    </Reveal>
                  )}
                </div>
              </section>
            )}

            {/* ── Every vitamin and mineral ── */}
            {result.showProduct && result.nutrients && (
              <section id="nutrition" aria-labelledby="nutrition-chapter" className="scroll-mt-24">
                <ChapterHeading n={chapterNo("nutrition")} id="nutrition-chapter" title="All vitamins & minerals" />
                <Reveal className="mt-8">
                  <NutrientExplorer nutrients={result.nutrients} />
                </Reveal>
              </section>
            )}

            {/* ── Safety & next steps ── */}
            <section id="next" aria-labelledby="next-heading" className="scroll-mt-24">
              <ChapterHeading n={chapterNo("next")} id="next-heading" title="Safety & next steps" />
              <div className="mt-8 space-y-6">
                <Reveal>
                  {result.safety.notes.length > 0 ? (
                    <SafetyCard level={result.safety.level} notes={result.safety.notes} />
                  ) : (
                    <div className="glass flex items-center gap-3 rounded-[var(--radius-glass)] p-5">
                      <ShieldCheck className="h-6 w-6 shrink-0 text-teal-deep" aria-hidden />
                      <p className="text-sm text-forest">
                        <strong className="font-medium">No safety concerns.</strong> Nothing in your answers suggests you should avoid any ingredient. If your health or medicines
                        change, take the assessment again.
                      </p>
                    </div>
                  )}
                </Reveal>

                <Reveal>{productOrDoctor}</Reveal>

                {result.showProduct && result.blends && (
                  <Reveal>
                    <details className="group">
                      <summary className="glass flex cursor-pointer list-none items-center justify-between gap-4 rounded-[var(--radius-glass)] p-6 sm:px-8">
                        <span className="font-display text-xl text-forest">What&rsquo;s in one serve, blend by blend</span>
                        <span className="text-sm text-teal-deep group-open:hidden">Show</span>
                        <span className="hidden text-sm text-teal-deep group-open:inline">Hide</span>
                      </summary>
                      <div className="mt-4">
                        <FormulaBars blends={result.blends} />
                      </div>
                    </details>
                  </Reveal>
                )}

                <Reveal>
                  <details className="group glass rounded-[var(--radius-glass)] p-6 sm:p-8">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
                      <h3 id="profile-heading" className="font-display text-xl text-forest">
                        Your answers
                      </h3>
                      <span className="text-sm text-teal-deep group-open:hidden">Show</span>
                      <span className="hidden text-sm text-teal-deep group-open:inline">Hide</span>
                    </summary>
                    <ul className="mt-5 grid gap-x-8 gap-y-2 text-[15px] leading-relaxed text-muted md:grid-cols-2">
                      {result.summary.map((l) => (
                        <li key={l.questionKey}>{l.text}</li>
                      ))}
                    </ul>
                  </details>
                </Reveal>

                <Reveal>
                  <NextSteps name={name} pdfHref={pdfHref} emailNote={emailNote} />
                </Reveal>
              </div>
              <Reveal className="mt-10 text-center">
                <p className="mx-auto max-w-2xl text-xs leading-relaxed text-muted">{DISCLAIMER}</p>
              </Reveal>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}

function ChapterHeading({ n, id, title }: { n: number; id: string; title: string }) {
  return (
    <Reveal className="flex items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest text-sm font-semibold text-white" aria-hidden>
        {n}
      </span>
      <h2 id={id} className="font-display text-3xl text-forest sm:text-4xl">
        {title}
      </h2>
    </Reveal>
  );
}

function AreaCard({
  area,
  index,
  nutrients,
  primary,
  summary,
}: {
  area: ResultArea;
  index: number;
  nutrients?: NonNullable<AssessmentResult["nutrients"]>["rows"];
  primary: "india" | "global";
  summary: AssessmentResult["summary"];
}) {
  return (
    <article className="glass-strong grid gap-8 rounded-[var(--radius-glass)] p-6 sm:p-9 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      {/* Left: what and why */}
      <div>
        <p className="text-xs tabular-nums text-muted">0{index + 1}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h3 className="font-display text-3xl text-forest">{area.name}</h3>
          <span className="text-xs font-medium">
            <LevelChip level={area.level} />
          </span>
        </div>
        <p className="mt-4 text-[15px] leading-relaxed text-muted">{area.copy}</p>

        <div className="mt-6">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-teal-deep">Why this is in your report</p>
          <ul className="mt-3 space-y-2">
            {area.isPriority && (
              <li className="flex gap-2 text-sm text-forest">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-deep" aria-hidden /> You chose this as a focus area
              </li>
            )}
            {area.reasons.map((r) => (
              <li key={r} className="flex gap-2 text-sm text-forest">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-deep" aria-hidden /> {r}
              </li>
            ))}
          </ul>
          <WhyThis evidence={area.evidence} summary={summary} isPriority={area.isPriority} />
        </div>

        {area.tips.length > 0 && (
          <div className="mt-6 rounded-2xl bg-white/55 p-5">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-teal-deep">Simple habits that help</p>
            <ul className="mt-3 space-y-1.5">
              {area.tips.map((t) => (
                <li key={t} className="flex gap-2 text-sm text-forest">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-deep" aria-hidden /> {t}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Right: what's in one serve for it */}
      <div className="@container">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-teal-deep">In one serve of COMPLETE+</p>
        <Stagger className="mt-4 grid gap-3 @lg:grid-cols-2">
          {area.ingredients.map((ing) => (
            <StaggerItem key={ing.key} className="flex gap-3 rounded-2xl bg-white/60 p-4">
              <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-sage/60">
                {ing.image ? <Image src={ing.image} alt="" fill sizes="48px" className="object-cover" /> : <Leaf className="absolute inset-0 m-auto h-5 w-5 text-teal" aria-hidden />}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-forest">{ing.name}</p>
                {ing.sharedWith && <span className="mt-1 inline-block whitespace-nowrap rounded-full bg-sage/70 px-2 py-0.5 text-[10px] text-muted">Also in {ing.sharedWith}</span>}
                <p className="text-xs text-teal-deep">
                  {ing.dose
                    ? `${ing.dose} · ${nutrientNote(nutrients, ing.key, primary) ?? (ing.rda ? `${ing.rda}% RDA` : "")}`.replace(/ · $/, "")
                    : ing.blendDose
                      ? `In ${ing.blend} · ${ing.blendDose}`
                      : ing.blend}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{ing.why}</p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </article>
  );
}

function SafetyCard({ level, notes }: { level: AssessmentResult["safety"]["level"]; notes: SafetyNote[] }) {
  const serious = level === "consult" || level === "stop";
  return (
    <div className={`h-full rounded-[var(--radius-glass)] border p-6 sm:p-8 ${serious ? "border-ember/30 bg-[#fff6ee]/80" : "glass"}`}>
      <div className="flex items-center gap-2">
        {serious ? <AlertTriangle className="h-5 w-5 text-ember-deep" aria-hidden /> : <Info className="h-5 w-5 text-teal" aria-hidden />}
        <h3 className="font-display text-2xl text-forest">{serious ? "Before you start" : "Good to know"}</h3>
      </div>
      <ul className="mt-4 space-y-4">
        {notes.map((n) => (
          <li key={n.key}>
            <p className="text-sm font-medium text-forest">{n.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">{n.message}</p>
            {n.ingredients.length > 0 && <p className="mt-1.5 text-xs text-ember-deep">Relevant ingredients: {n.ingredients.join(", ")}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** WhatsApp's mark (no icon set ships brand logos). */
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm0 18.15c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 4.54 0 8.24 3.7 8.24 8.24 0 4.55-3.7 8.24-8.24 8.24Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.16.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.51.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.13-.56-1.35-.77-1.85-.2-.48-.4-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28Z" />
    </svg>
  );
}

/**
 * The ending, once: where to go from here (detailed report, PDF), how to reach
 * the team, and where the emailed copy went.
 */
function NextSteps({ name, pdfHref, detailHref, emailNote }: { name?: string; pdfHref: string; detailHref?: string; emailNote: string }) {
  const tel = `tel:${SUPPORT.phone.replace(/\s+/g, "")}`;
  const contacts = [
    { href: SUPPORT.whatsapp, label: "Chat on WhatsApp", icon: <WhatsAppIcon className="h-5 w-5" />, external: true, primary: true },
    { href: `mailto:${SUPPORT.email}`, label: `Email ${SUPPORT.email}`, icon: <Mail className="h-5 w-5" aria-hidden />, external: false, primary: false },
    { href: tel, label: `Call ${SUPPORT.phone}`, icon: <Phone className="h-5 w-5" aria-hidden />, external: false, primary: false },
  ];
  return (
    <section aria-labelledby="next-steps-heading" className="rounded-[var(--radius-glass)] bg-forest p-6 text-white sm:p-8">
      <h2 id="next-steps-heading" className="font-display text-2xl sm:text-3xl">
        What next{name ? `, ${name}` : ""}?
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/80">
        {detailHref
          ? "The detailed report has every vitamin and mineral, what's in one serve and all your answers. Keep a copy as a PDF, or ask us anything."
          : "Keep a copy as a PDF, or ask us anything about your report."}
      </p>
      <div className="mt-5 flex flex-wrap gap-3 print:hidden">
        {detailHref && (
          <Link href={detailHref} className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-sm font-medium text-forest hover:bg-cream">
            View detailed report <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        )}
        <a href={pdfHref} download className="inline-flex h-11 items-center gap-2 rounded-full border border-white/30 px-6 text-sm font-medium text-white hover:bg-white/10">
          <Download className="h-4 w-4" aria-hidden /> Download PDF
        </a>
      </div>
      <div className="mt-6 flex flex-col gap-4 border-t border-white/15 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-white/80">
          <strong className="font-medium text-white">Questions about your results?</strong> Talk to the FUYL team — we usually reply within a day.
        </p>
        <ul className="flex gap-3 print:hidden" aria-label="Contact FUYL">
          {contacts.map((it) => (
            <li key={it.label}>
              <a
                href={it.href}
                {...(it.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                aria-label={it.label}
                title={it.label}
                className={`flex h-11 w-11 items-center justify-center rounded-full transition hover:-translate-y-0.5 ${it.primary ? "bg-[#25d366] text-white" : "bg-white/15 text-white hover:bg-white/25"}`}
              >
                {it.icon}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-xs text-white/60">{emailNote}</p>
    </section>
  );
}

/** Start a fresh assessment: clears this browser's finished one (the report keeps its own link). */
function RetakeButton() {
  return (
    <form action="/api/retake" method="post">
      <button type="submit" className="text-sm font-medium text-teal-deep underline-offset-4 hover:underline">
        Retake
      </button>
    </form>
  );
}
