import { readFileSync } from "node:fs";
import path from "node:path";
import { Document, Font, Image, Link, Page, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import type { Report, ReportSupplement } from "../report";
import { BAND_COLOUR, BMI_SCALE, EVIDENCE_COLOUR, T, bmiPosition } from "../theme";
import { RETAKE_LINE, START_SMALL } from "../rules/copy";

/**
 * The 4-page PDF report (Wellness Report design v1 - PDF report), built from
 * the stored report, so the PDF always matches the screen.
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

const ASSETS = path.join(process.cwd(), "assets", "std");
/** Images as data (a bare file path doesn't load in every runtime). */
const img = (file: string, format: "png" | "jpg") => ({ data: readFileSync(path.join(ASSETS, file)), format });
const LOGO = img("logo.png", "png");
const PRODUCT = img("product.jpg", "jpg");

const s = StyleSheet.create({
  page: { fontFamily: "Inter", fontSize: 9, color: T.ink, backgroundColor: "#ffffff", paddingTop: 74, paddingBottom: 56, paddingHorizontal: 40, lineHeight: 1.4 },
  header: { position: "absolute", top: 24, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: T.line, paddingBottom: 10 },
  headerText: { fontSize: 8.5, color: T.muted, textAlign: "right" },
  footer: { position: "absolute", bottom: 22, left: 40, right: 40, borderTopWidth: 1, borderTopColor: T.line, paddingTop: 8, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: T.muted },
  eyebrow: { fontSize: 8, letterSpacing: 1.4, color: T.rust, fontWeight: 600, textTransform: "uppercase" },
  h1: { fontSize: 20, fontWeight: 700, color: T.forest, marginTop: 4, letterSpacing: -0.3, lineHeight: 1.25 },
  h2: { fontSize: 18, fontWeight: 700, color: T.forest, marginTop: 4, marginBottom: 10, letterSpacing: -0.3, lineHeight: 1.25 },
  h3: { fontSize: 12, fontWeight: 700, color: T.forest, lineHeight: 1.3 },
  sub: { fontSize: 10, color: T.muted, marginTop: 4 },
  card: { borderWidth: 1, borderColor: T.line, borderRadius: 10, padding: 12, backgroundColor: "#ffffff" },
  row: { flexDirection: "row" },
  label: { fontSize: 7.5, letterSpacing: 1, fontWeight: 600, color: T.muted, textTransform: "uppercase" },
  chip: { borderRadius: 6, paddingVertical: 2.5, paddingHorizontal: 6, fontSize: 8, marginRight: 4, marginBottom: 4 },
  badge: { borderRadius: 8, paddingVertical: 1.5, paddingHorizontal: 6, fontSize: 7.5, fontWeight: 600 },
  tileLabel: { fontSize: 8.5, color: T.muted },
  tileValue: { fontSize: 18, fontWeight: 700, color: T.forest, marginTop: 2, lineHeight: 1.25 },
  small: { fontSize: 7.5, color: T.muted },
});

function Ring({ score, colour, size = 96 }: { score: number; colour: string; size?: number }) {
  const r = size / 2 - 7;
  const c = size / 2;
  const a = Math.max(0.001, Math.min(0.999, score / 100)) * 2 * Math.PI;
  const x = c + r * Math.sin(a);
  const y = c - r * Math.cos(a);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Path d={`M ${c} ${c - r} A ${r} ${r} 0 1 1 ${c - 0.01} ${c - r}`} stroke={T.track} strokeWidth={9} fill="none" />
      <Path d={`M ${c} ${c - r} A ${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${x} ${y}`} stroke={colour} strokeWidth={9} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

const Header = ({ r }: { r: Report }) => (
  <View style={s.header} fixed>
    <Image src={LOGO} style={{ width: 52 }} />
    <Text style={s.headerText}>
      Wellness Report{r.firstName ? ` · ${r.firstName}` : ""} · {fmtDate(r.createdAt)}
    </Text>
  </View>
);

const Footer = ({ text }: { text: string }) => (
  <View style={s.footer} fixed>
    <Text style={{ maxWidth: 440 }}>{text}</Text>
    <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
  </View>
);

const Chips = ({ items, bg, fg = T.ink, border }: { items: string[]; bg: string; fg?: string; border?: string }) => (
  <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
    {items.map((t) => (
      <Text key={t} style={[s.chip, { backgroundColor: bg, color: fg }, border ? { borderWidth: 1, borderColor: border } : {}]}>
        {t}
      </Text>
    ))}
  </View>
);

/** Two cards per row. */
function Pairs<T>({ items, render }: { items: T[]; render: (x: T) => React.ReactNode }) {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <>
      {rows.map((row, i) => (
        <View key={i} style={[s.row, { marginBottom: 8 }]} wrap={false}>
          {row.map((x, j) => (
            <View key={j} style={{ flex: 1, marginRight: j === 0 ? 8 : 0 }}>
              {render(x)}
            </View>
          ))}
          {row.length === 1 && <View style={{ flex: 1 }} />}
        </View>
      ))}
    </>
  );
}

const Supp = ({ x }: { x: ReportSupplement }) => (
  <View style={{ marginTop: 6 }}>
    <View style={[s.row, { justifyContent: "space-between", alignItems: "center" }]}>
      <Text style={{ fontSize: 9.5, fontWeight: 600, color: T.forest, flex: 1 }}>{x.name}</Text>
      {!x.byConcern && <Text style={[s.badge, { backgroundColor: EVIDENCE_COLOUR[x.evidence].bg, color: EVIDENCE_COLOUR[x.evidence].fg }]}>{x.evidence}</Text>}
    </View>
    {x.byConcern && (
      <View style={[s.row, { flexWrap: "wrap", alignItems: "center", marginTop: 3 }]}>
        {x.byConcern.map((c, i) => (
          <View key={c.concern} style={[s.row, { alignItems: "center", marginRight: 6, marginBottom: 2 }]}>
            <Text style={[s.badge, { backgroundColor: EVIDENCE_COLOUR[c.evidence].bg, color: EVIDENCE_COLOUR[c.evidence].fg }]}>{c.evidence}</Text>
            <Text style={{ fontSize: 8.5, color: T.forest, marginLeft: 3 }}>
              for {c.concern}
              {i < x.byConcern!.length - 1 ? "," : ""}
            </Text>
          </View>
        ))}
      </View>
    )}
    <Text style={{ fontSize: 8.5, color: T.muted, marginTop: 1 }}>{x.note}</Text>
  </View>
);

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** The last page's closing box: buy FUYL Complete+ or book a free consultation (both buttons on every report). */
const NextSteps = ({ shopUrl, consultUrl }: { shopUrl: string; consultUrl: string }) => (
  <View style={{ backgroundColor: T.forest, borderRadius: 12, padding: 16, marginTop: 6, marginBottom: 10 }} wrap={false}>
    <Text style={{ fontSize: 13, fontWeight: 700, color: "#ffffff", lineHeight: 1.3 }}>Your next step</Text>
    <Text style={{ fontSize: 9, color: "#ffffff", opacity: 0.85, marginTop: 3, marginBottom: 10 }}>
      Start FUYL Complete+ with your report discount, or talk your report through with a FUYL expert for free.
    </Text>
    <View style={s.row}>
      <Link src={shopUrl} style={[ctaBtn, { backgroundColor: T.rust, color: "#ffffff", marginRight: 8 }]}>
        Buy FUYL Complete+ · 10% off
      </Link>
      <Link src={consultUrl} style={[ctaBtn, { backgroundColor: "#ffffff", color: T.forest }]}>
        Book a Free Consultation
      </Link>
    </View>
  </View>
);
const ctaBtn = { flex: 1, fontSize: 10.5, fontWeight: 700, paddingVertical: 9, borderRadius: 8, textAlign: "center" as const, textDecoration: "none" as const };

export function StdReportPdf({ report: r, shopUrl, consultUrl }: { report: Report; shopUrl: string; consultUrl: string }) {
  const band = BAND_COLOUR[r.s1.band];
  return (
    <Document title="FUYL Wellness Report" author="FUYL">
      {/* Page 1: snapshot and Wellness Score */}
      <Page size="A4" style={s.page}>
        <Header r={r} />
        <Text style={s.eyebrow}>01 · Your snapshot</Text>
        <Text style={s.h1}>{r.headline}</Text>
        <Text style={s.sub}>{r.subline}</Text>

        <View style={[s.row, { marginTop: 14 }]}>
          <View style={[s.card, { width: 170, backgroundColor: T.bg, borderColor: T.bg, alignItems: "center", marginRight: 8 }]}>
            <View style={{ width: 96, height: 96 }}>
              <Ring score={r.s1.wellness} colour={band.bar} />
              <View style={{ position: "absolute", top: 24, left: 0, right: 0, alignItems: "center" }}>
                <Text style={{ fontSize: 26, fontWeight: 700, color: T.forest, lineHeight: 1.2 }}>{r.s1.wellness}</Text>
                <Text style={{ fontSize: 7.5, color: T.muted }}>out of 100</Text>
              </View>
            </View>
            <Text style={[s.badge, { marginTop: 8, backgroundColor: band.bg, color: band.fg }]}>{r.s1.band}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <View style={[s.row, { marginBottom: 8 }]}>
              {r.s1.bmi && (
                <View style={[s.card, { flex: 1, marginRight: 8 }]}>
                  <Text style={s.tileLabel}>BMI</Text>
                  <Text style={s.tileValue}>{r.s1.bmi.value}</Text>
                  <Text style={{ fontSize: 8.5, color: T.creamInk }}>{r.s1.bmi.band}</Text>
                </View>
              )}
              <View style={[s.card, { flex: 1 }]}>
                <Text style={s.tileLabel}>Focus areas</Text>
                <Text style={s.tileValue}>{r.s1.focus.count}</Text>
                <Text style={{ fontSize: 8.5, color: T.ink }}>{r.s1.focus.names}</Text>
              </View>
            </View>
            <View style={s.row}>
              <View style={[s.card, { flex: 1, marginRight: 8 }]}>
                <Text style={s.tileLabel}>Safety concerns</Text>
                <Text style={s.tileValue}>{r.s1.safety.count ? r.s1.safety.count : "None"}</Text>
                <Text style={{ fontSize: 8, color: r.s1.safety.count ? T.rust : T.sageDeep }}>{r.s1.safety.tap ?? "No medication noted"}</Text>
              </View>
              <View style={[s.card, { flex: 1, backgroundColor: T.sage, borderColor: T.sage }]}>
                <Text style={[s.eyebrow, { fontSize: 7.5 }]}>Start here</Text>
                <Text style={{ fontSize: 11, fontWeight: 700, color: T.forest, marginTop: 4, lineHeight: 1.3 }}>{r.quickWin}</Text>
              </View>
            </View>
          </View>
        </View>

        <Text style={[s.eyebrow, { marginTop: 18, marginBottom: 8 }]}>02 · Your Wellness Score</Text>
        {[0, 3].map((start) => (
          <View key={start} style={[s.row, { marginBottom: 8 }]}>
            {r.s2.pillars.slice(start, start + 3).map((p, j) => {
              const c = BAND_COLOUR[p.band];
              return (
                <View key={p.id} style={[s.card, { flex: 1, marginRight: j < 2 ? 8 : 0 }]}>
                  <View style={[s.row, { justifyContent: "space-between" }]}>
                    <Text style={{ fontSize: 10, fontWeight: 600, color: T.forest }}>{p.name}</Text>
                    <Text style={{ fontSize: 14, fontWeight: 700, color: T.forest, lineHeight: 1.2 }}>{p.score}</Text>
                  </View>
                  <View style={{ height: 4, backgroundColor: T.track, borderRadius: 2, marginTop: 5 }}>
                    <View style={{ height: 4, width: `${p.score}%`, backgroundColor: c.bar, borderRadius: 2 }} />
                  </View>
                  <View style={[s.row, { marginTop: 6 }]}>
                    <Text style={[s.badge, { backgroundColor: c.bg, color: c.fg }]}>{p.band}</Text>
                  </View>
                  <Text style={{ fontSize: 8, color: T.muted, marginTop: 5 }}>{p.tap}</Text>
                  {p.creditNote && <Text style={{ fontSize: 7, color: T.faint, marginTop: 3 }}>{p.creditNote}</Text>}
                </View>
              );
            })}
          </View>
        ))}
        {r.s2.bmi && (
          <View style={[s.card, s.row, { alignItems: "center" }]} wrap={false}>
            <View style={{ width: 230, marginRight: 16 }}>
              <Text style={{ fontSize: 10, fontWeight: 600, color: T.forest }}>
                Your BMI <Text style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.2 }}>{r.s2.bmi.value}</Text> <Text style={{ fontSize: 9, color: T.creamInk }}>{r.s2.bmi.band}</Text>
              </Text>
              <View style={{ marginTop: 12 }}>
                <View style={{ position: "absolute", top: -9, left: `${bmiPosition(r.s2.bmi.value) * 100}%`, marginLeft: -4 }}>
                  <Svg width={8} height={6} viewBox="0 0 8 6">
                    <Path d="M0 0 L8 0 L4 6 Z" fill={T.forest} />
                  </Svg>
                </View>
                <View style={s.row}>
                  {BMI_SCALE.map((b) => (
                    <View key={b.band} style={{ flex: b.to - b.from, height: 6, backgroundColor: b.colour, marginRight: 1.5 }} />
                  ))}
                </View>
                <View style={[s.row, { marginTop: 3 }]}>
                  {BMI_SCALE.map((b) => (
                    <Text key={b.band} style={{ flex: b.to - b.from, fontSize: 7, color: T.muted }}>
                      {b.label}
                    </Text>
                  ))}
                </View>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 9, color: T.ink }}>{r.s2.bmi.suggestion}</Text>
              <Text style={[s.small, { marginTop: 4 }]}>{r.s2.bmi.note}</Text>
            </View>
          </View>
        )}
        <Footer text={r.s2.scoreNote} />
      </Page>

      {/* Page 2: daily changes */}
      <Page size="A4" style={s.page}>
        <Header r={r} />
        <Text style={s.eyebrow}>03 · Daily changes</Text>
        <Text style={s.h2}>Small swaps for your focus areas</Text>
        {r.s3.areas.map((a, i) => (
          <View key={a.area} style={{ marginBottom: 6 }}>
            <View style={[s.row, { alignItems: "center", marginBottom: 6 }]} wrap={false}>
              <Text style={[s.badge, { backgroundColor: T.sage, color: T.forest, fontSize: 9, marginRight: 6 }]}>{i + 1}</Text>
              <Text style={s.h3}>{a.name}</Text>
            </View>
            <Pairs
              items={a.concerns}
              render={(c) => (
                <View style={[s.card, { minHeight: 90 }]}>
                  <Text style={s.label}>{c.name}</Text>
                  <Text style={{ fontSize: 9.5, fontWeight: 600, color: T.forest, marginTop: 4, marginBottom: 6 }}>{c.why}</Text>
                  {c.food.length > 0 && (
                    <View style={s.row}>
                      <Text style={[s.label, { width: 26, color: T.sageDeep, marginTop: 3 }]}>Eat</Text>
                      <View style={{ flex: 1 }}>
                        <Chips items={c.food} bg={T.sage} />
                      </View>
                    </View>
                  )}
                  {c.lifestyle.length > 0 && (
                    <View style={s.row}>
                      <Text style={[s.label, { width: 26, color: T.rust, marginTop: 3 }]}>Do</Text>
                      <View style={{ flex: 1 }}>
                        <Chips items={c.lifestyle} bg={T.rustSoft} />
                      </View>
                    </View>
                  )}
                  {c.worthChecking && (
                    <Text style={{ backgroundColor: T.cream, color: T.creamInk, fontSize: 8, padding: 6, borderRadius: 6, marginTop: 4 }}>
                      <Text style={{ fontWeight: 700 }}>Worth checking: </Text>
                      {c.worthChecking}
                    </Text>
                  )}
                  {c.doctorNote && (
                    <Text style={{ backgroundColor: T.cream, color: T.creamInk, fontSize: 8, padding: 6, borderRadius: 6, marginTop: 4 }}>
                      <Text style={{ fontWeight: 700 }}>Doctor first: </Text>
                      {c.doctorNote}
                    </Text>
                  )}
                </View>
              )}
            />
          </View>
        ))}
        {r.extras?.somethingElse && <Text style={[s.small, { marginTop: 4 }]}>You also mentioned: “{r.extras?.somethingElse}”. Your doctor is the best person to talk to about it.</Text>}
        <Footer text={START_SMALL} />
      </Page>

      {/* Page 3: what people commonly use */}
      <Page size="A4" style={s.page}>
        <Header r={r} />
        <Text style={s.eyebrow}>04 · What people commonly use</Text>
        <Text style={s.h2}>Popular supplements</Text>
        {r.s4.hidden ? (
          <Text style={{ backgroundColor: T.cream, color: T.creamInk, padding: 12, borderRadius: 8, fontSize: 10 }}>{r.s4.message}</Text>
        ) : (
          <>
            {r.s4.reminder && <Text style={{ backgroundColor: T.cream, color: T.creamInk, padding: 8, borderRadius: 6, fontSize: 8.5, marginBottom: 8 }}>{r.s4.reminder}</Text>}
            <Text style={{ fontSize: 9.5, color: T.muted }}>{r.s4.intro}</Text>
            <View style={[s.row, { alignItems: "center", marginTop: 6, marginBottom: 10 }]}>
              <Text style={{ fontSize: 8.5, color: T.muted, marginRight: 6 }}>Evidence:</Text>
              {(["Strong", "Moderate", "Limited"] as const).map((e) => (
                <Text key={e} style={[s.badge, { backgroundColor: EVIDENCE_COLOUR[e].bg, color: EVIDENCE_COLOUR[e].fg, marginRight: 4 }]}>
                  {e}
                </Text>
              ))}
            </View>
            {r.s4.areas.map((a) => (
              <View key={a.area} style={{ marginBottom: 6 }}>
                <Text style={[s.h3, { marginBottom: 6 }]}>{a.name}</Text>
                {a.shared.length > 0 && (
                  <View style={[s.card, { backgroundColor: "#eef3ee", borderColor: "#eef3ee", marginBottom: 8 }]} wrap={false}>
                    <Text style={[s.label, { color: T.sageDeep }]}>For both concerns</Text>
                    <View style={s.row}>
                      {a.shared.map((x, j) => (
                        <View key={x.name} style={{ flex: 1, marginRight: j < a.shared.length - 1 ? 12 : 0 }}>
                          <Supp x={x} />
                        </View>
                      ))}
                    </View>
                  </View>
                )}
                <Pairs
                  items={a.concerns}
                  render={(c) => (
                    <View style={s.card}>
                      <Text style={s.label}>{c.name}</Text>
                      {c.items.length ? c.items.map((x) => <Supp key={x.name} x={x} />) : <Text style={{ fontSize: 8.5, color: T.muted, marginTop: 4 }}>{c.id && a.shared.length ? "Covered by the shared supplements above." : "The habits in section 3 matter most here."}</Text>}
                    </View>
                  )}
                />
              </View>
            ))}
          </>
        )}
        <Footer text="Check with your doctor before starting any supplement." />
      </Page>

      {/* Page 4: where FUYL fits */}
      <Page size="A4" style={s.page}>
        <Header r={r} />
        {r.s5.hidden ? (
          <>
            {/* The product is shown to everyone; here the safety note replaces the per-concern ingredient match. */}
            <View style={[s.row, { marginBottom: 12 }]}>
              <Image src={PRODUCT} style={{ width: 150, height: 150, borderRadius: 10, marginRight: 16 }} />
              <View style={{ flex: 1, justifyContent: "center" }}>
                <Text style={s.eyebrow}>05 · Where FUYL fits</Text>
                <Text style={[s.h2, { marginBottom: 6 }]}>FUYL Complete+</Text>
                <Link src={shopUrl} style={{ marginTop: 4, backgroundColor: T.rust, color: "#ffffff", fontSize: 10.5, fontWeight: 700, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8, textDecoration: "none", alignSelf: "flex-start" }}>
                  Get FUYL Complete+ · 10% off
                </Link>
              </View>
            </View>
            <Text style={{ backgroundColor: T.cream, color: T.creamInk, padding: 12, borderRadius: 8, fontSize: 10, marginBottom: 8 }}>{r.s5.message}</Text>
          </>
        ) : (
          <>
            <View style={[s.row, { marginBottom: 12 }]}>
              <Image src={PRODUCT} style={{ width: 150, height: 150, borderRadius: 10, marginRight: 16 }} />
              <View style={{ flex: 1, justifyContent: "center" }}>
                <Text style={s.eyebrow}>05 · Where FUYL fits</Text>
                <Text style={[s.h2, { marginBottom: 6 }]}>How FUYL Complete+ lines up with your focus areas</Text>
                <Text style={{ fontSize: 10.5, fontWeight: 600, color: T.forest }}>{r.s5.countLine}</Text>
                <Link src={shopUrl} style={{ marginTop: 10, backgroundColor: T.rust, color: "#ffffff", fontSize: 10.5, fontWeight: 700, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8, textDecoration: "none", alignSelf: "flex-start" }}>
                  Get FUYL Complete+ · 10% off
                </Link>
              </View>
            </View>
            {r.s5.reminder && <Text style={{ backgroundColor: T.cream, color: T.creamInk, padding: 8, borderRadius: 6, fontSize: 8.5, marginBottom: 8 }}>{r.s5.reminder}</Text>}
            {r.s5.areas.map((a) => (
              <View key={a.area} style={[s.card, { marginBottom: 8 }]} wrap={false}>
                <View style={[s.row, { alignItems: "center", flexWrap: "wrap", marginBottom: 6 }]}>
                  <Text style={[s.h3, { marginRight: 8 }]}>{a.name}</Text>
                  {a.shared && (
                    <>
                      <Text style={{ fontSize: 8.5, color: T.sageDeep, fontWeight: 600, marginRight: 6 }}>For both concerns:</Text>
                      <Chips items={a.shared.ingredients} bg="#ffffff" border={T.line} />
                    </>
                  )}
                </View>
                <View style={s.row}>
                  {a.concerns.map((c, j) => (
                    <View key={c.id} style={{ flex: 1, marginRight: j < a.concerns.length - 1 ? 12 : 0 }}>
                      <Text style={s.label}>{c.name}</Text>
                      <Text style={{ fontSize: 8.5, color: T.ink, marginTop: 2, marginBottom: 4 }}>{c.line}</Text>
                      {c.ingredients.length > 0 && <Chips items={c.ingredients} bg={T.sage} />}
                    </View>
                  ))}
                </View>
              </View>
            ))}
          </>
        )}
        <NextSteps shopUrl={shopUrl} consultUrl={consultUrl} />
        <View style={{ marginTop: 2 }}>
          {!r.s5.hidden && <Text style={[s.small, { marginBottom: 4 }]}>{r.s5.footer}</Text>}
          <Text style={[s.small, { marginBottom: 4 }]}>{r.footer}</Text>
        </View>
        <Footer text={RETAKE_LINE} />
      </Page>
    </Document>
  );
}
