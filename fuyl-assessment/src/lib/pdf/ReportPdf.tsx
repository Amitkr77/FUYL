import path from "node:path";
import { Document, Font, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { bmiAdvice, type AssessmentResult, type CoverStatus, type GapReport, type NutrientGap, type NutrientRow } from "@/engine";
import { concernGroups, concernIngredients, concernHeadline, isConcernReport, OTHER_UNMATCHED, TAKING_LABEL, EVIDENCE_LABEL, EVIDENCE_LEGEND, SECTION, shortName, splitTips, type ConcernGroup, type GroupTip } from "@/engine/concernReport";
import { showsOverallScore } from "@/engine/findings";

/**
 * The downloadable report — a real, paginated A4 PDF generated on the server
 * (no browser print). Same story and order as the web report: takeaway →
 * wellbeing → your gaps & how COMPLETE+ fills them → focus areas (+ common
 * ingredients) → every nutrient → safety & next steps. One daily-need guideline (the person's
 * primary one) throughout, and the product is described once, after safety.
 *
 * Reports with concerns (the concern-based assessment) follow the summary's
 * four sections instead: health score → what helps → supplements people use →
 * COMPLETE+ for your concerns → safety & next steps.
 */

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
Font.register({
  family: "Inter",
  fonts: [
    { src: path.join(FONT_DIR, "Inter-400.woff"), fontWeight: 400 },
    { src: path.join(FONT_DIR, "Inter-500.woff"), fontWeight: 500 },
    { src: path.join(FONT_DIR, "Inter-600.woff"), fontWeight: 600 },
    { src: path.join(FONT_DIR, "Inter-700.woff"), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

const C = {
  forest: "#12291f",
  muted: "#4a5a3a",
  teal: "#00897b",
  diet: "#b8741a",
  serve: "#4a5fc1",
  global: "#c45a1c",
  amount: "#3f5148",
  track: "#e6ece0",
  sage: "#dde8c8",
  cream: "#f4f7ef",
  line: "#d9e3cb",
  ember: "#a3481a",
  warnBg: "#fdf3ea",
};

const s = StyleSheet.create({
  page: { fontFamily: "Inter", fontSize: 10, color: C.forest, paddingTop: 44, paddingBottom: 54, paddingHorizontal: 44, lineHeight: 1.45 },
  footer: { position: "absolute", bottom: 22, left: 44, right: 44, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: C.muted },
  eyebrow: { fontSize: 8, letterSpacing: 1.6, textTransform: "uppercase", color: C.teal, fontWeight: 600 },
  h1: { fontSize: 30, fontWeight: 700, letterSpacing: -0.6, marginTop: 6, lineHeight: 1.15 },
  h2: { fontSize: 17, fontWeight: 700, letterSpacing: -0.3, marginTop: 4, marginBottom: 10 },
  h3: { fontSize: 13, fontWeight: 600 },
  p: { color: C.muted },
  card: { backgroundColor: C.cream, borderRadius: 10, padding: 14, marginBottom: 10 },
  chip: { backgroundColor: C.sage, borderRadius: 8, paddingVertical: 2, paddingHorizontal: 7, fontSize: 8, fontWeight: 500, marginRight: 4 },
  row: { flexDirection: "row" },
  tile: { flex: 1, backgroundColor: "#ffffff", borderRadius: 8, padding: 10, marginRight: 8, borderWidth: 1, borderColor: C.line },
  tileNum: { fontSize: 20, fontWeight: 700, lineHeight: 1.1 },
  tileLabel: { fontSize: 8, color: C.muted, marginTop: 5, lineHeight: 1.3 },
  chapter: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  chapterNo: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.forest, color: "#ffffff", fontSize: 9, fontWeight: 700, textAlign: "center", paddingTop: 4, marginRight: 8 },
});

const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-IN") : n.toLocaleString("en-IN", { maximumFractionDigits: 1 }));
const LEVEL = { high: "High match", moderate: "Moderate match", mild: "Mild match" } as const;
const STATUS: Record<CoverStatus, { label: string; color: string }> = {
  covered: { label: "Filled by one serve", color: C.teal },
  almost: { label: "Almost filled", color: C.serve },
  partly: { label: "Partly filled", color: C.ember },
};

function Footer({ name }: { name?: string }) {
  return (
    <View style={s.footer} fixed>
      <Text>FUYL wellness report{name ? ` · ${name}` : ""}</Text>
      <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
    </View>
  );
}

function Chapter({ n, title }: { n: number; title: string }) {
  return (
    <View style={s.chapter} minPresenceAhead={80}>
      <Text style={s.chapterNo}>{n}</Text>
      <Text style={{ ...s.h2, marginTop: 0, marginBottom: 0 }}>{title}</Text>
    </View>
  );
}

/** One serve vs the daily need (primary guideline only), with a marker at 100%. */
function NutrientRowPdf({ r, global }: { r: NutrientRow; global: boolean }) {
  const need = global ? r.global : r.india;
  const pct = global ? r.globalPct : r.indiaPct;
  const scale = Math.max(100, Math.min(pct, 200)) * 1.05;
  const w = (v: number) => `${(Math.min(v, scale) / scale) * 100}%`;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 1.5, borderBottomWidth: 0.5, borderBottomColor: C.line }} wrap={false}>
      <View style={{ width: 150, flexDirection: "row", alignItems: "baseline" }}>
        <Text style={{ fontSize: 8.5, fontWeight: 500, width: 62 }}>{r.name.replace(/\s*\(.*\)$/, "")}</Text>
        <Text style={{ fontSize: 7, color: C.muted }}>
          {fmt(r.amount)} of {fmt(need)} {r.unit}
        </Text>
      </View>
      <View style={{ flex: 1, height: 10, marginHorizontal: 8, justifyContent: "center" }}>
        <View style={{ height: 5, backgroundColor: C.track, borderRadius: 3 }} />
        <View style={{ position: "absolute", left: 0, height: 5, width: w(pct), backgroundColor: C.amount, borderRadius: 3 }} />
        <View style={{ position: "absolute", left: w(100), width: 2, height: 10, backgroundColor: C.teal }} />
      </View>
      <Text style={{ width: 70, fontSize: 8, fontWeight: 600, textAlign: "right" }}>{pct}% of need</Text>
    </View>
  );
}

const statusOf = (g: NutrientGap): CoverStatus => g.status ?? (g.totalPct >= 100 ? "covered" : g.totalPct >= 90 ? "almost" : "partly");

/** Meals (estimated) + one serve, stacked, in % of the daily need (marker at 100%). */
function GapBar({ g }: { g: NutrientGap }) {
  const scale = Math.max(100, Math.min(g.totalPct, 200)) * 1.05;
  const dietW = Math.min(g.dietPct, scale);
  const serveW = Math.max(0, Math.min(g.servePct, scale - dietW));
  const w = (v: number) => `${(v / scale) * 100}%`;
  return (
    <View style={{ height: 10, marginVertical: 3, justifyContent: "center" }}>
      <View style={{ height: 5, backgroundColor: C.track, borderRadius: 3 }} />
      {dietW > 0 && <View style={{ position: "absolute", left: 0, height: 5, width: w(dietW), backgroundColor: C.diet, borderRadius: 3 }} />}
      {serveW > 0 && <View style={{ position: "absolute", left: w(dietW), height: 5, width: w(serveW), backgroundColor: C.serve, borderRadius: 3 }} />}
      <View style={{ position: "absolute", left: w(100), width: 2, height: 10, backgroundColor: C.forest }} />
    </View>
  );
}

/** "Your gaps & how COMPLETE+ fills them" — the ranked gaps, why, the fill, and what it doesn't cover. */
function GapsPdf({ gaps }: { gaps: GapReport }) {
  return (
    <View style={{ marginBottom: 6 }}>
      <Text style={{ ...s.p, fontSize: 8.5, marginBottom: 6 }}>
        Estimated from your answers about a typical week, against your daily need ({gaps.primary === "global" ? "US NIH" : "ICMR-NIN 2020"}). A rough guide, not a blood test.
      </Text>
      {gaps.items.length > 0 && (
        <View style={{ ...s.row, marginBottom: 4, alignItems: "center" }}>
          <View style={{ width: 14, height: 5, backgroundColor: C.diet, borderRadius: 2, marginRight: 4 }} />
          <Text style={{ fontSize: 7.5, color: C.muted, marginRight: 14 }}>Your meals (estimated)</Text>
          <View style={{ width: 14, height: 5, backgroundColor: C.serve, borderRadius: 2, marginRight: 4 }} />
          <Text style={{ fontSize: 7.5, color: C.muted, marginRight: 14 }}>One serve of COMPLETE+</Text>
          <View style={{ width: 2, height: 9, backgroundColor: C.forest, marginRight: 4 }} />
          <Text style={{ fontSize: 7.5, color: C.muted }}>Your daily need</Text>
        </View>
      )}
      {gaps.items.length === 0 && <Text style={{ fontSize: 9, color: C.muted }}>Your usual meals already give about your full daily need of every nutrient we could estimate.</Text>}
      {gaps.items.map((g, i) => {
        const st = STATUS[statusOf(g)];
        return (
          <View key={g.key} style={{ paddingVertical: 5, borderBottomWidth: 0.5, borderBottomColor: C.line }} wrap={false}>
            <View style={{ ...s.row, justifyContent: "space-between" }}>
              <Text style={{ fontSize: 9.5, fontWeight: 600 }}>
                {i + 1}. {g.name}
              </Text>
              <Text style={{ fontSize: 8, fontWeight: 600, color: st.color }}>{st.label}</Text>
            </View>
            <GapBar g={g} />
            <Text style={{ fontSize: 8.5 }}>
              Your meals about {g.dietPct}% · one serve +{g.servePct}% = <Text style={{ fontWeight: 600 }}>about {g.totalPct}%</Text> of your daily need
            </Text>
            {g.reasons.length > 0 && <Text style={{ fontSize: 8, color: C.muted }}>Why: {g.reasons.join(". ")}.</Text>}
            {g.tip && <Text style={{ fontSize: 8, color: C.muted }}>To close the rest: {g.tip}</Text>}
          </View>
        );
      })}
      {gaps.notCovered.length > 0 && (
        <View style={{ ...s.card, marginTop: 8, marginBottom: 0 }} wrap={false}>
          <Text style={{ fontSize: 8, fontWeight: 600, color: C.teal, marginBottom: 2 }}>NOT COVERED BY COMPLETE+</Text>
          {gaps.notCovered.map((n) => (
            <Text key={n.key} style={{ fontSize: 8.5 }}>
              • {n.name}: {n.text} {n.tip}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

function Tile({ n, label, color, last }: { n: string; label: string; color?: string; last?: boolean }) {
  return (
    <View style={{ ...s.tile, ...(last ? { marginRight: 0 } : {}) }}>
      <Text style={{ ...s.tileNum, ...(color ? { color } : {}) }}>{n}</Text>
      <Text style={s.tileLabel}>{label}</Text>
    </View>
  );
}

/** Wellness score + pillars, and the BMI card. */
function WellbeingPdf({ result, showScore, advice = false }: { result: AssessmentResult; showScore: boolean; advice?: boolean }) {
  return (
    <>
      {result.wellness && (
        <View style={{ ...s.card, marginTop: 6, flexDirection: "row", alignItems: "center" }} wrap={false}>
          {showScore && (
            <View style={{ width: 120, alignItems: "center", marginRight: 16 }}>
              <Text style={{ ...s.eyebrow, textAlign: "center" }}>Wellness score</Text>
              <Text style={{ fontSize: 34, fontWeight: 700, marginTop: 6, lineHeight: 1 }}>{result.wellness.score}</Text>
              <Text style={{ fontSize: 8, color: C.muted, marginTop: 2 }}>out of 100 · {result.wellness.label}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            {result.wellness.pillars.map((p) => (
              <View key={p.key} style={{ flexDirection: "row", alignItems: "center", marginBottom: 3 }}>
                <Text style={{ width: 80, fontSize: 8.5 }}>{p.name}</Text>
                <View style={{ flex: 1, height: 5, backgroundColor: C.track, borderRadius: 3, marginHorizontal: 6 }}>
                  <View style={{ height: 5, width: `${Math.max(2, p.score)}%`, backgroundColor: C.teal, borderRadius: 3 }} />
                </View>
                <Text style={{ width: 20, fontSize: 8.5, fontWeight: 600, textAlign: "right" }}>{p.score}</Text>
              </View>
            ))}
            {(result.wellness.notAssessed ?? []).map((p) => (
              <View key={p.key} style={{ flexDirection: "row", alignItems: "center", marginBottom: 3 }}>
                <Text style={{ width: 80, fontSize: 8.5, color: C.muted }}>{p.name}</Text>
                <Text style={{ flex: 1, fontSize: 8, color: C.muted, marginHorizontal: 6 }}>{p.mentioned ? "Not assessed — you mentioned this, but we didn’t ask more" : "Not assessed — we didn’t ask about this"}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 7, color: C.muted, marginTop: 2 }}>
              {showScore
                ? `Higher is better. Based only on what you told us${result.wellness.notAssessed?.length ? ` (${result.wellness.pillars.length} of ${result.wellness.pillars.length + result.wellness.notAssessed.length} areas)` : ""}, not a medical test.`
                : `Higher is better. We asked about only ${result.wellness.pillars.length === 1 ? "one area" : `${result.wellness.pillars.length} areas`} — too few for a fair overall score. Not a medical test.`}
            </Text>
          </View>
        </View>
      )}

      {result.body && (
        <View style={{ ...s.card, marginTop: 4, flexDirection: "row", alignItems: "center" }} wrap={false}>
          <View style={{ width: 120, alignItems: "center", marginRight: 16 }}>
            <Text style={{ ...s.eyebrow, textAlign: "center" }}>BMI</Text>
            <Text style={{ fontSize: 26, fontWeight: 700, marginTop: 4, lineHeight: 1 }}>{result.body.bmi.toFixed(1)}</Text>
            <Text style={{ fontSize: 8, color: C.muted, marginTop: 2 }}>{result.body.label}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 9 }}>
              {result.body.heightCm} cm · {result.body.weightKg} kg. For your height, a healthy weight is about {result.body.healthyRange[0]}–{result.body.healthyRange[1]} kg.
            </Text>
            <Text style={{ fontSize: 7, color: C.muted, marginTop: 3 }}>
              {result.body.standard === "asian" ? `Cut-offs for ${result.body.population ?? "Asian adults"} (WHO Asia-Pacific): healthy 18.5–22.9.` : "WHO cut-offs: healthy 18.5–24.9."}
              {result.body.olderAdult ? " Over 65, a slightly higher BMI is often fine." : ""} BMI is a screening number and can&apos;t tell muscle from fat.
            </Text>
            {advice && (
              <View style={{ marginTop: 5 }}>
                <Text style={{ fontSize: 7.5, fontWeight: 600, letterSpacing: 0.8, color: C.teal, marginBottom: 2 }}>WHAT TO DO</Text>
                {(result.body.advice ?? bmiAdvice(result.body.category)).map((t) => (
                  <Text key={t} style={{ fontSize: 8.5 }}>
                    • {t}
                  </Text>
                ))}
              </View>
            )}
          </View>
        </View>
      )}
    </>
  );
}

/** Last page: safety notes, the product (or "see your doctor"), the answers, sources. */
function SafetyPage({
  result,
  chapter,
  productTitle,
  productUrl,
  disclaimer,
  support,
  globalFirst,
  ingredientCount = result.coverage.ingredientCount,
}: {
  result: AssessmentResult;
  chapter: number;
  /** Ingredients in this report (the concern-based report counts section 4's list). */
  ingredientCount?: number;
  productTitle: string;
  productUrl: string;
  disclaimer: string;
  support: { email: string; phone: string };
  globalFirst: boolean;
}) {
  const name = result.name;
  return (
    <Page size="A4" style={s.page}>
      <Chapter n={chapter} title="Safety & next steps" />
      {result.safety.notes.length > 0 ? (
        result.safety.notes.map((n) => (
          <View key={n.key} style={{ ...s.card, backgroundColor: C.warnBg }} wrap={false}>
            <Text style={{ fontWeight: 600 }}>{n.title}</Text>
            <Text style={{ ...s.p, marginTop: 2 }}>{n.message}</Text>
            {n.ingredients.length > 0 && <Text style={{ fontSize: 8, color: C.ember, marginTop: 3 }}>Relevant ingredients: {n.ingredients.join(", ")}</Text>}
          </View>
        ))
      ) : (
        <View style={s.card}>
          <Text>No safety concerns came up in your answers. If your health or medicines change, take the assessment again.</Text>
        </View>
      )}

      {result.showProduct ? (
        <View style={{ ...s.card, marginTop: 8 }} wrap={false}>
          <Text style={{ fontWeight: 600 }}>About COMPLETE+</Text>
          <Text style={{ ...s.p, marginTop: 3 }}>
            {productTitle} brings together {ingredientCount} of the ingredients in this report in one daily 10 g serve. Learn more at{" "}
            {productUrl.replace(/^https?:\/\//, "").split("?")[0]}.
          </Text>
          <Text style={{ fontSize: 7.5, color: C.muted, marginTop: 4 }}>COMPLETE+ is a dietary supplement, not a medicine. If you take medicines or have a health condition, check with your doctor first.</Text>
        </View>
      ) : (
        <View style={{ ...s.card, marginTop: 8 }} wrap={false}>
          <Text style={{ fontWeight: 600 }}>Please speak to your doctor first</Text>
          <Text style={{ ...s.p, marginTop: 3 }}>Based on your answers we can&apos;t recommend COMPLETE+ right now. Your doctor can advise on the right nutrition for you.</Text>
        </View>
      )}

      {result.summary.length > 0 && (
        <View style={{ marginTop: 10 }}>
          <Text style={{ ...s.h3, marginBottom: 4 }}>Your answers</Text>
          {result.summary.map((l) => (
            <Text key={l.questionKey} style={{ fontSize: 8.5, color: C.muted }}>
              • {l.text}
            </Text>
          ))}
        </View>
      )}

      <View style={{ marginTop: 14, borderTopWidth: 0.5, borderTopColor: C.line, paddingTop: 8 }}>
        <Text style={{ fontSize: 8, color: C.muted }}>
          Questions about your results? {support.email} · {support.phone}
        </Text>
        <Text style={{ fontSize: 7, color: C.muted, marginTop: 6 }}>
          Sources: {globalFirst ? "US National Institutes of Health RDA/AI (adults 19–50)" : "ICMR-NIN “Nutrient Requirements for Indians” (2020)"}; Indian Food Composition Tables (IFCT 2017).
        </Text>
        <Text style={{ fontSize: 7, color: C.muted, marginTop: 4 }}>{disclaimer}</Text>
      </View>
      <Footer name={name} />
    </Page>
  );
}

/** Small uppercase label above a list. */
function Label({ children, color = C.teal }: { children: string; color?: string }) {
  return <Text style={{ fontSize: 7.5, fontWeight: 600, letterSpacing: 0.8, color, marginTop: 6, marginBottom: 2 }}>{children}</Text>;
}

/** Priority block heading: area, then each concern (with the follow-up answer). */
function GroupHeadPdf({ g }: { g: ConcernGroup }) {
  return (
    <>
      <Text style={{ ...s.eyebrow, fontSize: 7 }}>{g.fromOther ? "From what you told us" : "Your priority"}</Text>
      <Text style={{ ...s.h3, marginTop: 2 }}>{g.areaName}</Text>
      <Text style={{ fontSize: 8, color: C.muted, marginTop: 1 }}>{g.concerns.map((c) => (c.detail ? `${c.title} (${c.detail})` : c.title)).join(" · ")}</Text>
    </>
  );
}

/** Shared tips first, then each concern's own under a small label (same as the web report). */
function TipsPdf({ items }: { items: GroupTip[] }) {
  const { shared, byConcern } = splitTips(items);
  const bullet = (t: string) => (
    <Text key={t} style={{ fontSize: 8.5 }}>
      • {t}
    </Text>
  );
  return (
    <>
      {shared.map(bullet)}
      {byConcern.map((g) => (
        <View key={g.label} style={{ marginTop: 3 }}>
          <Text style={{ fontSize: 7, fontWeight: 600, color: C.teal, letterSpacing: 0.5 }}>FOR {g.label.toUpperCase()}</Text>
          {g.tips.map(bullet)}
        </View>
      ))}
    </>
  );
}

const EVIDENCE_COLOR = { strong: "#1f6b4f", moderate: "#8a5a12", weak: "#5b6658" } as const;

/** The concern-based report: the summary's four sections, then safety & next steps. */
function ConcernReportPdf({
  result,
  date,
  productTitle,
  productUrl,
  disclaimer,
  support,
}: {
  result: AssessmentResult;
  date: string;
  productTitle: string;
  productUrl: string;
  disclaimer: string;
  support: { email: string; phone: string };
}) {
  const name = result.name;
  const concerns = result.concerns ?? [];
  const checks = result.safety.notes.filter((n) => n.level === "consult" || n.level === "caution");
  const items = concernIngredients(concerns);
  const groups = concernGroups(concerns);
  // Section 4 shares the supplements page only when that page is short; otherwise it starts a page of its own.
  const breakBeforeComplete = groups.length > 2 || groups.reduce((n, g) => n + g.supplements.length, 0) > 4;
  const showProduct = result.showProduct && items.length > 0;
  const n = { score: 1, helps: 2, supplements: 3, complete: 4, next: !concerns.length ? 3 : showProduct ? 5 : 4 };
  const focusCount = new Set(concerns.map((c) => c.area)).size;
  const glance: { n: string; label: string; color?: string }[] = [
    ...(result.wellness && showsOverallScore(result.wellness) ? [{ n: `${result.wellness.score}/100`, label: `Wellness · ${result.wellness.label}` }] : []),
    ...(result.body ? [{ n: result.body.bmi.toFixed(1), label: `BMI · ${result.body.label}` }] : []),
    { n: String(focusCount), label: focusCount === 1 ? "Focus area" : "Focus areas" },
    { n: checks.length ? String(checks.length) : "Clear", label: checks.length ? "To check with a doctor" : "Safety check", color: checks.length ? C.ember : C.teal },
  ];
  return (
    <Document title={`FUYL wellness report${name ? ` — ${name}` : ""}`} author="FUYL" subject="Personalised wellness assessment" creator="FUYL Assessment">
      <Page size="A4" style={s.page}>
        <Text style={s.eyebrow}>Your FUYL wellness report · {date}</Text>
        <Text style={s.h1}>{name ? `Made for ${name}` : "Your wellness report"}</Text>
        <Text style={{ fontSize: 13, fontWeight: 600, marginTop: 10, lineHeight: 1.35 }}>{concernHeadline(result)}</Text>
        {checks.length > 0 && (
          <View style={{ ...s.card, backgroundColor: C.warnBg, marginTop: 12, marginBottom: 0 }}>
            <Text style={{ fontSize: 9 }}>
              <Text style={{ fontWeight: 600 }}>Before you start anything new:</Text> {checks.length === 1 ? "one thing" : `${checks.length} things`} to check with your doctor — see
              &quot;Safety &amp; next steps&quot;.
            </Text>
          </View>
        )}

        <View style={{ ...s.row, marginTop: 14 }}>
          {glance.map((t, i) => (
            <Tile key={t.label} {...t} last={i === glance.length - 1} />
          ))}
        </View>

        {(result.wellness || result.body) && (
          <View style={{ marginTop: 16 }}>
            <Chapter n={n.score} title={SECTION.score.title} />
            <Text style={{ ...s.p, fontSize: 8.5, marginBottom: 4 }}>{SECTION.score.intro}</Text>
            <WellbeingPdf result={result} showScore={showsOverallScore(result.wellness)} advice />
          </View>
        )}

        <View style={{ marginTop: 14 }} break={Boolean(result.wellness || result.body)}>
          <Chapter n={n.helps} title={SECTION.helps.title} />
          <Text style={{ ...s.p, fontSize: 8.5, marginBottom: 6 }}>{SECTION.helps.intro}</Text>
          {groups.map((g) => (
            <View key={g.area} style={s.card} wrap={false}>
              <GroupHeadPdf g={g} />
              <View style={{ ...s.row, marginTop: 2 }}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Label>FOODS THAT HELP</Label>
                  <TipsPdf items={g.foods} />
                </View>
                <View style={{ flex: 1 }}>
                  <Label>HABITS THAT HELP</Label>
                  <TipsPdf items={g.habits} />
                </View>
              </View>
              {g.doctorNotes.length > 0 && (
                <>
                  <Label color={C.ember}>WHEN TO SEE A DOCTOR</Label>
                  {g.doctorNotes.map((t) => (
                    <Text key={t} style={{ fontSize: 8, color: C.ember }}>
                      {t}
                    </Text>
                  ))}
                </>
              )}
            </View>
          ))}
          {result.otherGoal && !result.otherGoal.matched && (
            <View style={s.card} wrap={false}>
              <Text style={{ ...s.eyebrow, fontSize: 7 }}>You also mentioned</Text>
              <Text style={{ ...s.h3, marginTop: 2 }}>“{result.otherGoal.text}”</Text>
              <Text style={{ ...s.p, fontSize: 8.5, marginTop: 3 }}>{OTHER_UNMATCHED}</Text>
            </View>
          )}
        </View>
        <Footer name={name} />
      </Page>

      {concerns.length > 0 && (
      <Page size="A4" style={s.page}>
        <Chapter n={n.supplements} title={SECTION.supplements.title} />
        <Text style={{ ...s.p, fontSize: 8.5, marginBottom: 3 }}>{SECTION.supplements.intro}</Text>
        <Text style={{ fontSize: 7.5, color: C.muted, marginBottom: 8 }}>{EVIDENCE_LEGEND.map((e) => `${e.level}: ${e.text}`).join(" · ")}.</Text>
        {groups.map((g) => (
          <View key={g.area} style={s.card} wrap={false}>
            <GroupHeadPdf g={g} />
            <View style={{ marginTop: 4 }}>
              {g.supplements.map((sp) => (
                <View key={sp.name} style={{ ...s.row, paddingVertical: 3, borderTopWidth: 0.5, borderTopColor: C.line }}>
                  <View style={{ width: 150, marginRight: 10 }}>
                    <Text style={{ fontSize: 9, fontWeight: 600 }}>{sp.name}</Text>
                    <Text style={{ fontSize: 7.5, fontWeight: 600, color: EVIDENCE_COLOR[sp.evidence], marginTop: 1 }}>{EVIDENCE_LABEL[sp.evidence]}</Text>
                    {sp.for && <Text style={{ fontSize: 7.5, color: C.teal, marginTop: 1 }}>For {sp.for.join(" & ").toLowerCase()}</Text>}
                    {sp.taking && <Text style={{ fontSize: 7.5, fontWeight: 600, color: C.forest, marginTop: 1 }}>{TAKING_LABEL}</Text>}
                  </View>
                  <Text style={{ flex: 1, fontSize: 8.5, color: C.muted }}>{sp.note}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}

        {showProduct && (
          <View style={{ marginTop: 16 }} break={breakBeforeComplete}>
            <Chapter n={n.complete} title={SECTION.complete.title} />
            <Text style={{ ...s.p, fontSize: 8.5, marginBottom: 6 }}>{SECTION.complete.intro(items.length)}</Text>
            {groups.map((g, gi) => (
              <View key={g.area} wrap={false}>
                <View style={{ ...s.card, paddingVertical: 6 }}>
                  <Text style={{ ...s.h3 }}>{g.areaName}</Text>
                  {g.concerns.map((c) => (
                    <View key={c.key} style={{ ...s.row, marginTop: 3 }}>
                      <Text style={{ width: 150, marginRight: 10, fontSize: 8.5, fontWeight: 600 }}>{c.title}</Text>
                      <Text style={{ flex: 1, fontSize: 8.5, color: C.teal }}>{c.ingredients.map((i) => shortName(i.name)).join(" · ")}</Text>
                    </View>
                  ))}
                </View>
                {/* The product line stays with the last block, so it never ends up alone on a page. */}
                {gi === groups.length - 1 && (
                  <Text style={{ fontSize: 8.5, marginTop: 4 }}>
                    {productTitle} — learn more at {productUrl.replace(/^https?:\/\//, "").split("?")[0]}.
                  </Text>
                )}
              </View>
            ))}
          </View>
        )}
        <Footer name={name} />
      </Page>
      )}

      <SafetyPage result={result} chapter={n.next} productTitle={productTitle} productUrl={productUrl} disclaimer={disclaimer} support={support} globalFirst={result.nutrients?.primary === "global"} ingredientCount={items.length} />
    </Document>
  );
}

export function ReportPdf({
  result,
  createdAt,
  productTitle,
  productUrl,
  disclaimer,
  support,
}: {
  result: AssessmentResult;
  createdAt: Date;
  productTitle: string;
  productUrl: string;
  disclaimer: string;
  support: { email: string; phone: string };
}) {
  const name = result.name;
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(createdAt);
  if (isConcernReport(result)) return <ConcernReportPdf result={result} date={date} productTitle={productTitle} productUrl={productUrl} disclaimer={disclaimer} support={support} />;
  const globalFirst = result.nutrients?.primary === "global";
  const checks = result.safety.notes.filter((n) => n.level === "consult" || n.level === "caution");
  const basis = result.nutrients?.basis === "male" ? "adult men" : result.nutrients?.basis === "female" ? "adult women" : "adults (the higher of men's and women's values)";
  const gaps = result.showProduct ? result.gaps : undefined;
  const filled = gaps ? gaps.items.filter((g) => statusOf(g) === "covered").length : 0;
  const showScore = showsOverallScore(result.wellness);
  const guideline = globalFirst ? "US NIH" : "ICMR-NIN 2020";

  // Chapters are numbered in the order they appear (some are skipped).
  const order = [
    ...(result.wellness || result.body ? ["wellbeing"] : []),
    ...(gaps ? ["gaps"] : []),
    ...(result.areas.length ? ["areas"] : []),
    ...(result.showProduct && result.nutrients ? ["nutrition"] : []),
    "next",
  ];
  const no = (id: string) => order.indexOf(id) + 1;

  const tiles: { n: string; label: string; color?: string }[] = [
    ...(gaps
      ? [
          { n: String(gaps.items.length), label: gaps.items.length === 1 ? "gap in your meals" : "gaps in your meals" },
          { n: `${filled}/${gaps.items.length}`, label: "filled by one serve" },
        ]
      : []),
    { n: String(result.areas.length), label: result.areas.length === 1 ? "focus area" : "focus areas" },
    ...(!gaps && showScore && result.wellness ? [{ n: `${result.wellness.score}`, label: `wellness score /100 · ${result.wellness.label}` }] : []),
    { n: checks.length ? String(checks.length) : "Clear", label: checks.length ? "to check with a doctor" : "safety check", color: checks.length ? C.ember : C.teal },
  ];

  return (
    <Document title={`FUYL wellness report${name ? ` — ${name}` : ""}`} author="FUYL" subject="Personalised wellness assessment" creator="FUYL Assessment">
      {/* ── Takeaway + your gaps ── */}
      <Page size="A4" style={s.page}>
        <Text style={s.eyebrow}>Your FUYL wellness report · {date}</Text>
        <Text style={s.h1}>{name ? `Made for ${name}` : "Your wellness report"}</Text>
        {result.findings?.headline && <Text style={{ fontSize: 13, fontWeight: 600, marginTop: 10, lineHeight: 1.35 }}>{result.findings.headline}</Text>}

        {checks.length > 0 && (
          <View style={{ ...s.card, backgroundColor: C.warnBg, marginTop: 12, marginBottom: 0 }}>
            <Text style={{ fontSize: 9 }}>
              <Text style={{ fontWeight: 600 }}>Before you start anything new:</Text> {checks.length === 1 ? "one thing" : `${checks.length} things`} to check with your doctor — see
              &quot;Safety &amp; next steps&quot;.
            </Text>
          </View>
        )}

        <View style={{ ...s.row, marginTop: 14 }}>
          {tiles.map((t, i) => (
            <Tile key={t.label} {...t} last={i === tiles.length - 1} />
          ))}
        </View>

        {(result.findings?.points ?? []).length > 0 && (
          <View style={{ marginTop: 12 }}>
            {result.findings!.points.map((p) => (
              <View key={p.text} style={{ ...s.row, marginBottom: 4 }}>
                <Text style={{ color: C.teal, marginRight: 6 }}>•</Text>
                <Text style={{ flex: 1, fontSize: 9.5 }}>{p.text}</Text>
              </View>
            ))}
          </View>
        )}

        {(result.wellness || result.body) && (
          <View style={{ marginTop: 16 }}>
            <Chapter n={no("wellbeing")} title="Your wellbeing" />
            <WellbeingPdf result={result} showScore={showScore} />
          </View>
        )}

        {gaps && (
          <View style={{ marginTop: 16 }} break={Boolean(result.wellness && result.body)}>
            <Chapter n={no("gaps")} title="Your gaps & how COMPLETE+ fills them" />
            <GapsPdf gaps={gaps} />
          </View>
        )}
        <Footer name={name} />
      </Page>

      {/* ── Focus areas ── */}
      {result.areas.length > 0 && (
        <Page size="A4" style={s.page}>
          <Chapter n={no("areas")} title="Your focus areas" />
          <Text style={{ ...s.p, fontSize: 8.5, marginBottom: 8 }}>
            High, Moderate or Mild match shows how strongly your answers point to each area. It is not a health score or a diagnosis.
          </Text>
          {result.areas.map((a, i) => (
            <View key={a.key} style={s.card} wrap={false}>
              <View style={{ ...s.row, justifyContent: "space-between", alignItems: "center" }}>
                <Text style={s.h3}>
                  {String(i + 1).padStart(2, "0")} · {a.name}
                </Text>
                <Text style={s.chip}>{LEVEL[a.level]}</Text>
              </View>
              <Text style={{ ...s.p, marginTop: 6 }}>{a.copy}</Text>
              {(a.isPriority || a.reasons.length > 0) && (
                <View style={{ marginTop: 6 }}>
                  <Text style={{ fontSize: 8, fontWeight: 600, color: C.teal, marginBottom: 2 }}>WHY THIS IS IN YOUR REPORT</Text>
                  {a.isPriority && <Text style={{ fontSize: 9 }}>• You chose this as a focus area</Text>}
                  {a.reasons.map((r) => (
                    <Text key={r} style={{ fontSize: 9 }}>
                      • {r}
                    </Text>
                  ))}
                </View>
              )}
              {a.tips.length > 0 && (
                <>
                  <Text style={{ fontSize: 8, fontWeight: 600, color: C.teal, marginTop: 6, marginBottom: 2 }}>SIMPLE HABITS THAT HELP</Text>
                  {a.tips.map((t) => (
                    <Text key={t} style={{ fontSize: 9 }}>
                      • {t}
                    </Text>
                  ))}
                </>
              )}
              {result.showProduct && a.ingredients.length > 0 && (
                <>
                  <Text style={{ fontSize: 8, fontWeight: 600, color: C.teal, marginTop: 6, marginBottom: 2 }}>IN ONE SERVE OF COMPLETE+</Text>
                  <Text style={{ fontSize: 9 }}>{a.ingredients.map((x) => x.name + (x.dose ? ` (${x.dose})` : "")).join(" · ")}</Text>
                </>
              )}
            </View>
          ))}
          {result.showProduct && result.commonIngredients && result.commonIngredients.length > 0 && (
            <View style={{ ...s.card, marginTop: 4 }} wrap={false}>
              <Text style={{ fontSize: 8, fontWeight: 600, color: C.teal, marginBottom: 2 }}>COMMON TO YOUR FOCUS AREAS</Text>
              <Text style={{ fontSize: 8, color: C.muted, marginBottom: 4 }}>These ingredients in COMPLETE+ support more than one of your areas at once.</Text>
              {result.commonIngredients.map((c) => (
                <Text key={c.key} style={{ fontSize: 9 }}>
                  • <Text style={{ fontWeight: 600 }}>{c.name.replace(/\s*\(.*\)$/, "")}</Text>
                  {c.dose ? ` (${c.dose})` : ""} — {c.areas.join(", ")}
                </Text>
              ))}
            </View>
          )}
          {result.alsoNoted && result.alsoNoted.length > 0 && (
            <View style={{ ...s.card, marginTop: 4 }} wrap={false}>
              <Text style={{ fontSize: 8, fontWeight: 600, color: C.teal, marginBottom: 2 }}>ALSO NOTICED IN YOUR ANSWERS</Text>
              <Text style={{ fontSize: 8, color: C.muted, marginBottom: 4 }}>Outside your focus areas, so we didn&apos;t ask more — worth keeping an eye on.</Text>
              {result.alsoNoted.map((n) => (
                <Text key={n.key} style={{ fontSize: 9 }}>
                  • {n.name}: {n.reasons.join("; ")}
                </Text>
              ))}
            </View>
          )}
          <Footer name={name} />
        </Page>
      )}

      {/* ── Every vitamin and mineral ── */}
      {result.showProduct && result.nutrients && (
        <Page size="A4" style={s.page}>
          <Chapter n={no("nutrition")} title="All vitamins & minerals in one serve" />
          <Text style={{ ...s.p, marginBottom: 8 }}>
            How much of your daily need one 10 g serve of COMPLETE+ provides on its own ({guideline}, for {basis}). Your gaps above add what your meals already give.
          </Text>
          <View style={{ ...s.row, marginBottom: 6, alignItems: "center" }}>
            <View style={{ width: 14, height: 5, backgroundColor: C.amount, borderRadius: 2, marginRight: 4 }} />
            <Text style={{ fontSize: 7.5, color: C.muted, marginRight: 14 }}>One serve</Text>
            <View style={{ width: 2, height: 9, backgroundColor: C.teal, marginRight: 4 }} />
            <Text style={{ fontSize: 7.5, color: C.muted }}>Your daily need (100%)</Text>
          </View>
          {result.nutrients.rows.map((r) => (
            <NutrientRowPdf key={r.key} r={r} global={globalFirst} />
          ))}
          <Text style={{ fontSize: 7.5, color: C.muted, marginTop: 8 }}>
            A supplement adds to what you get from food; it isn&apos;t meant to cover 100% on its own.
            {result.nutrients.dietEstimated && " Meal estimates are rough averages from typical Indian portions (IFCT 2017) and your answers, not a lab measurement."}
          </Text>
          <Footer name={name} />
        </Page>
      )}

      <SafetyPage result={result} chapter={no("next")} productTitle={productTitle} productUrl={productUrl} disclaimer={disclaimer} support={support} globalFirst={globalFirst} />
    </Document>
  );
}
