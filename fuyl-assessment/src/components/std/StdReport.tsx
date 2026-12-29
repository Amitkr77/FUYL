"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Download, Share2, Trash2 } from "lucide-react";
import type { Report, ReportSupplement } from "@/std/report";
import type { Band } from "@/std/score";
import { BAND_COLOUR, BMI_SCALE, EVIDENCE_COLOUR, T, bmiPosition } from "@/std/theme";
import { RETAKE_LINE } from "@/std/rules/copy";

/**
 * The report on screen (Wellness Report design v1, phone). Built only from the
 * stored report, so it always matches what was first shown, the PDF and the
 * email. Interactive bits: pillar tiles, the safety tile, share and delete.
 */

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={clsx("text-[12px] font-semibold uppercase tracking-[0.16em]", className)} style={{ color: T.rust }}>{children}</p>;
}

export function Ring({ score, band, size = 220 }: { score: number; band: Band; size?: number }) {
  const r = size / 2 - 16;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={T.track} strokeWidth={22} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={BAND_COLOUR[band].bar}
          strokeWidth={22}
          strokeLinecap="round"
          strokeDasharray={`${(c * score) / 100} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
         
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[64px] font-bold leading-none tracking-tight" style={{ color: T.forest }}>
          {score}
        </span>
        <span className="mt-1 text-sm" style={{ color: T.muted }}>
          out of 100
        </span>
      </div>
    </div>
  );
}

export const Pill = ({ band, className }: { band: Band; className?: string }) => (
  <span className={clsx("inline-block rounded-full px-3 py-1 text-[13px] font-semibold", className)} style={{ background: BAND_COLOUR[band].bg, color: BAND_COLOUR[band].fg }}>
    {band}
  </span>
);

export const Card = ({ children, className, style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) => (
  <div className={clsx("rounded-[22px] bg-white p-5", className)} style={{ boxShadow: "0 1px 2px rgba(31,58,46,0.04), 0 8px 24px -16px rgba(31,58,46,0.18)", ...style }}>
    {children}
  </div>
);

export function Tile({ label, value, note, noteColour, onClick, open }: { label: string; value: React.ReactNode; note: string; noteColour?: string; onClick?: () => void; open?: boolean }) {
  const body = (
    <>
      <p className="text-[13px]" style={{ color: T.muted }}>
        {label}
      </p>
      <p className="mt-1 text-[28px] font-bold leading-tight" style={{ color: T.forest }}>
        {value}
      </p>
      <p className="mt-0.5 text-[13px] font-medium" style={{ color: noteColour ?? T.ink }}>
        {note}
      </p>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} aria-expanded={open} className="text-left">
      <Card className="h-full">{body}</Card>
    </button>
  ) : (
    <Card>{body}</Card>
  );
}

const SECTIONS = [
  { id: "snapshot", label: "Snapshot" },
  { id: "score", label: "Wellness Score" },
  { id: "habits", label: "Daily changes" },
  { id: "supplements", label: "Supplements" },
  { id: "fuyl", label: "Where FUYL fits" },
] as const;

/** Desktop columns for area cards: one area → one wide card, two → two columns, three → three. */
const areaCols = (n: number) => (n <= 1 ? "" : n === 2 ? "lg:grid-cols-2" : "lg:grid-cols-2 xl:grid-cols-3");
/** Inside a lone wide card, lay its concerns out side by side. */
const wideInner = (n: number, concerns: number) => (n <= 1 && concerns > 1 ? "lg:grid lg:grid-cols-2 lg:gap-x-8" : "");

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mt-2 text-[28px] font-bold leading-tight tracking-tight lg:text-[34px]" style={{ color: T.forest }}>
    {children}
  </h2>
);

export function StdReport({ report: r, token }: { report: Report; token: string }) {
  const lowest = [...r.s2.pillars].sort((a, b) => a.score - b.score)[0];
  const [pillar, setPillar] = useState(lowest?.id);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const selected = r.s2.pillars.find((p) => p.id === pillar);
  const good = selected && (selected.band === "Strong" || selected.band === "Good");
  const s4n = r.s4.hidden ? 0 : r.s4.areas.length;
  const s5n = r.s5.hidden ? 0 : r.s5.areas.length;

  return (
    <div style={{ color: T.ink }}>
      <SectionNav token={token} />
      <div className="mx-auto w-full max-w-[560px] px-4 pb-16 pt-6 lg:max-w-[1150px] lg:px-8 lg:pt-8">
        {/* 01 · Snapshot */}
        <header className="flex items-start justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.webp" alt="FUYL" className="h-12 w-auto lg:h-14" />
          <p className="text-right text-sm leading-snug" style={{ color: T.muted }}>
            Wellness Report{r.firstName ? ` · ${r.firstName}` : ""}
            <br />
            {fmtDate(r.createdAt)}
          </p>
        </header>

        <section id="snapshot" className="mt-7 scroll-mt-24 lg:mt-10 lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
          <div>
            <Eyebrow>Your snapshot</Eyebrow>
            <h1 className="mt-2 text-[30px] font-bold leading-[1.12] tracking-tight sm:text-[34px] lg:text-[46px]" style={{ color: T.forest }}>
              {r.headline}
            </h1>
            <Card className="mt-6 flex flex-col items-center px-6 py-8 text-center lg:flex-row lg:gap-8 lg:px-8 lg:text-left">
              <Ring score={r.s1.wellness} band={r.s1.band} />
              <div className="flex flex-col items-center lg:items-start">
                <Pill band={r.s1.band} className="mt-5 lg:mt-0" />
                <p className="mt-4 text-[16px] leading-relaxed lg:text-[17px]" style={{ color: T.ink }}>
                  {r.subline}
                </p>
              </div>
            </Card>
          </div>

          <div className="lg:pt-[3.25rem]">
            <div className="mt-4 grid grid-cols-2 gap-3 lg:mt-0">
              <Tile label="Wellness Score" value={r.s1.wellness} note={r.s1.band} noteColour={BAND_COLOUR[r.s1.band].fg} />
              {r.s1.bmi ? (
                <Tile label="BMI" value={r.s1.bmi.value} note={r.s1.bmi.band} noteColour={T.creamInk} />
              ) : (
                <Tile label="BMI" value="–" note="Not shared" noteColour={T.muted} />
              )}
              <Tile label="Focus areas" value={r.s1.focus.count} note={r.s1.focus.names} />
              {r.s1.safety.count ? (
                <Tile
                  label="Safety concerns"
                  value={r.s1.safety.count}
                  note={safetyOpen ? "Tap to hide" : "Tap to see"}
                  noteColour={T.rust}
                  onClick={() => setSafetyOpen((v) => !v)}
                  open={safetyOpen}
                />
              ) : (
                <Tile label="Safety concerns" value="None" note="No medication noted" noteColour={T.sageDeep} />
              )}
            </div>
            {safetyOpen && r.s1.safety.tap && (
              <p className="mt-3 rounded-2xl px-4 py-3 text-[14px] leading-relaxed" style={{ background: T.cream, color: T.creamInk }}>
                {r.s1.safety.tap}
              </p>
            )}
            <div className="mt-4 rounded-[22px] px-6 py-6" style={{ background: T.forest }}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: T.peach }}>
                Start here
              </p>
              <p className="mt-2 text-[22px] font-bold leading-snug text-white">{r.quickWin}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-white/75">One small habit tomorrow morning. The rest of your plan is below.</p>
            </div>
            <a
              href="#score"
              className="mt-4 flex h-14 w-full items-center justify-center rounded-2xl border-2 text-[16px] font-semibold lg:hidden"
              style={{ borderColor: T.forest, color: T.forest }}
            >
              See your full report
            </a>
          </div>
        </section>

        {/* 02 · Wellness Score */}
        <section id="score" className="mt-14 scroll-mt-24 lg:mt-20">
          <Eyebrow>02 · Your Wellness Score</Eyebrow>
          <H2>Six pillars, one score</H2>
          <p className="mt-2 text-[16px] leading-relaxed lg:max-w-3xl lg:text-[17px]" style={{ color: T.muted }}>
            {r.s2.summary} Tap a pillar to see why.
          </p>
          <div className="mt-5 lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {r.s2.pillars.map((p) => {
                const c = BAND_COLOUR[p.band];
                const on = p.id === pillar;
                return (
                  <button key={p.id} type="button" onClick={() => setPillar(p.id)} aria-pressed={on} className="text-left transition-transform hover:-translate-y-0.5">
                    <Card className="h-full" style={on ? { boxShadow: `inset 0 0 0 2px ${T.forest}` } : undefined}>
                      <div className="flex items-baseline justify-between">
                        <span className="text-[16px] font-semibold" style={{ color: T.forest }}>
                          {p.name}
                        </span>
                        <span className="text-[26px] font-bold" style={{ color: T.forest }}>
                          {p.score}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 rounded-full" style={{ background: T.track }}>
                        <div className="h-1.5 rounded-full" style={{ width: `${p.score}%`, background: c.bar }} />
                      </div>
                      <Pill band={p.band} className="mt-3 !text-[12px]" />
                    </Card>
                  </button>
                );
              })}
            </div>
            <div className="lg:sticky lg:top-24">
              {selected && (
                <Card className="mt-3 lg:mt-0" key={selected.id}>
                  <p className="text-[15px] font-semibold" style={{ color: good ? T.sageDeep : T.rust }}>
                    {selected.name}: {good ? "what's working" : "what pulled it down"}
                  </p>
                  <p className="mt-1 text-[16px] leading-relaxed">{selected.tap}</p>
                  {selected.creditNote && (
                    <p className="mt-2 text-[13px]" style={{ color: T.muted }}>
                      {selected.creditNote}
                    </p>
                  )}
                </Card>
              )}
              {r.s2.bmi && <BmiCard bmi={r.s2.bmi} />}
            </div>
          </div>
          <p className="mt-4 text-[13px] leading-relaxed" style={{ color: T.muted }}>
            {r.s2.scoreNote}
          </p>
        </section>

        {/* 03 · Daily changes */}
        <section id="habits" className="mt-14 scroll-mt-24 lg:mt-20">
          <Eyebrow>03 · Daily changes</Eyebrow>
          <H2>Small swaps for your focus areas</H2>
          <div className="mt-5 flex flex-col gap-4 lg:gap-5">
            {r.s3.areas.map((a, i) => (
              <Card key={a.area} className="lg:p-7">
                <div className="flex items-center gap-3 border-b pb-3" style={{ borderColor: T.line }}>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[15px] font-semibold" style={{ background: T.sage, color: T.forest }}>
                    {i + 1}
                  </span>
                  <h3 className="text-[19px] font-bold lg:text-[21px]" style={{ color: T.forest }}>
                    {a.name}
                  </h3>
                </div>
                <div className={clsx("lg:grid lg:gap-8", a.concerns.length > 1 && "lg:grid-cols-2")}>
                  {a.concerns.map((c, j) => (
                    <div key={c.id} className={clsx("pt-4", j > 0 && "mt-4 border-t lg:mt-0 lg:border-l lg:border-t-0 lg:pl-8")} style={{ borderColor: T.line }}>
                      <p className="text-[12px] font-semibold uppercase tracking-[0.1em]" style={{ color: T.muted }}>
                        {c.name}
                      </p>
                      <p className="mt-1.5 text-[16px] font-semibold leading-snug" style={{ color: T.forest }}>
                        {c.why}
                      </p>
                      {c.food.length > 0 && <ChipRow label="Eat" labelColour={T.sageDeep} items={c.food} bg={T.sage} />}
                      {c.lifestyle.length > 0 && <ChipRow label="Do" labelColour={T.rust} items={c.lifestyle} bg={T.rustSoft} />}
                      {c.worthChecking && (
                        <p className="mt-3 rounded-xl px-3.5 py-2.5 text-[14px] leading-relaxed" style={{ background: T.cream, color: T.creamInk }}>
                          <b>Worth checking:</b> {c.worthChecking}
                        </p>
                      )}
                      {c.doctorNote && (
                        <p className="mt-3 rounded-xl px-3.5 py-2.5 text-[14px] leading-relaxed" style={{ background: T.cream, color: T.creamInk }}>
                          <b>Doctor first:</b> {c.doctorNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
          {r.extras?.somethingElse && (
            <p className="mt-4 text-[14px] leading-relaxed" style={{ color: T.muted }}>
              You also mentioned: “{r.extras?.somethingElse}”. Your doctor is the best person to talk to about it.
            </p>
          )}
        </section>

        {/* 04 · What people commonly use */}
        <section id="supplements" className="mt-14 scroll-mt-24 lg:mt-20">
          <Eyebrow>04 · What people commonly use</Eyebrow>
          <H2>Popular supplements</H2>
          {r.s4.hidden ? (
            <Notice className="mt-4">{r.s4.message}</Notice>
          ) : (
            <>
              {r.s4.reminder && <Notice className="mt-4">{r.s4.reminder}</Notice>}
              <div className="lg:flex lg:items-end lg:justify-between lg:gap-8">
                <p className="mt-3 text-[16px] leading-relaxed lg:max-w-2xl lg:text-[17px]" style={{ color: T.muted }}>
                  {r.s4.intro}
                </p>
                <div className="mt-4 flex shrink-0 flex-wrap items-center gap-2 text-[14px]" style={{ color: T.muted }}>
                  Evidence:
                  {(["Strong", "Moderate", "Limited"] as const).map((e) => (
                    <Badge key={e} evidence={e} />
                  ))}
                </div>
              </div>
              <div className={clsx("mt-4 grid items-start gap-4 lg:mt-6 lg:gap-5", areaCols(r.s4.areas.length))}>
                {r.s4.areas.map((a) => (
                  <Card key={a.area}>
                    <h3 className="border-b pb-3 text-[19px] font-bold" style={{ color: T.forest, borderColor: T.line }}>
                      {a.name}
                    </h3>
                    {a.shared.length > 0 && (
                      <div className="mt-4 rounded-2xl px-4 pb-4 pt-3" style={{ background: "#eef3ee" }}>
                        <p className="text-[12px] font-semibold uppercase tracking-[0.1em]" style={{ color: T.sageDeep }}>
                          For both concerns
                        </p>
                        {a.shared.map((x) => (
                          <Supp key={x.name} x={x} />
                        ))}
                      </div>
                    )}
                    <div className={wideInner(s4n, a.concerns.length)}>
                    {a.concerns.map((c) => (
                      <div key={c.id} className="mt-4 border-t pt-4" style={{ borderColor: T.line }}>
                        <p className="text-[12px] font-semibold uppercase tracking-[0.1em]" style={{ color: T.muted }}>
                          {c.name}
                        </p>
                        {c.items.length ? (
                          c.items.map((x) => <Supp key={x.name} x={x} />)
                        ) : (
                          <p className="mt-2 text-[14px]" style={{ color: T.muted }}>
                            {a.shared.length ? "Covered by the shared supplements above." : "The habits in section 3 matter most here."}
                          </p>
                        )}
                      </div>
                    ))}
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </section>

        {/* 05 · Where FUYL fits */}
        <section id="fuyl" className="mt-14 scroll-mt-24 lg:mt-20">
          {r.s5.hidden ? (
            <>
              {/* The product is shown to everyone; here the safety note replaces the per-concern ingredient match. */}
              <div className="overflow-hidden rounded-[22px] p-5 lg:grid lg:grid-cols-2 lg:items-center lg:gap-10 lg:p-10" style={{ background: T.forest }}>
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: T.peach }}>
                    05 · Where FUYL fits
                  </p>
                  <h2 className="mt-2 text-[26px] font-bold leading-tight text-white lg:text-[36px]">FUYL Complete+</h2>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/std/product.jpg" alt="FUYL Complete+ tin and sachet" className="mt-5 aspect-[4/3] w-full rounded-2xl object-cover lg:mt-0" />
              </div>
              <Notice className="mt-4">{r.s5.message}</Notice>
            </>
          ) : (
            <>
              <div className="overflow-hidden rounded-[22px] p-5 lg:grid lg:grid-cols-2 lg:items-center lg:gap-10 lg:p-10" style={{ background: T.forest }}>
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: T.peach }}>
                    05 · Where FUYL fits
                  </p>
                  <h2 className="mt-2 text-[26px] font-bold leading-tight text-white lg:text-[36px]">How FUYL Complete+ lines up with your focus areas</h2>
                  <div className="hidden lg:block">
                    <p className="mt-5 text-[18px] font-semibold leading-snug text-white/90">{r.s5.countLine}</p>
                    <ShopButton token={token} className="mt-6 max-w-sm" />
                    <p className="mt-2 text-[13px] text-white/60">Your report discount is applied at checkout.</p>
                  </div>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/std/product.jpg" alt="FUYL Complete+ tin and sachet" className="mt-5 aspect-[4/3] w-full rounded-2xl object-cover lg:mt-0" />
              </div>
              {r.s5.reminder && <Notice className="mt-4">{r.s5.reminder}</Notice>}
              <div className={clsx("mt-4 grid items-start gap-4 lg:mt-6 lg:gap-5", areaCols(r.s5.areas.length))}>
                {r.s5.areas.map((a) => (
                  <Card key={a.area}>
                    <h3 className="text-[19px] font-bold" style={{ color: T.forest }}>
                      {a.name}
                    </h3>
                    {a.shared && (
                      <div className="mt-3 rounded-2xl px-4 py-3" style={{ background: "#eef3ee" }}>
                        <p className="text-[14px] font-semibold" style={{ color: T.sageDeep }}>
                          {a.shared.line}
                        </p>
                        <Chips items={a.shared.ingredients} bg="#ffffff" border />
                      </div>
                    )}
                    <div className={wideInner(s5n, a.concerns.length)}>
                    {a.concerns.map((c) => (
                      <div key={c.id} className="mt-4">
                        <p className="text-[12px] font-semibold uppercase tracking-[0.1em]" style={{ color: T.muted }}>
                          {c.name}
                        </p>
                        <p className="mt-0.5 text-[15px]">{c.line}</p>
                        {c.ingredients.length > 0 && <Chips items={c.ingredients} bg={T.sage} />}
                      </div>
                    ))}
                    </div>
                  </Card>
                ))}
              </div>
              {/* Phone only: on desktop the FUYL banner above already shows this line. */}
              <p className="mt-5 text-center text-[18px] font-bold leading-snug lg:hidden" style={{ color: T.forest }}>
                <CountLine text={r.s5.countLine} />
              </p>
              <p className="mt-6 text-[13px] leading-relaxed lg:mx-auto lg:max-w-3xl lg:text-center" style={{ color: T.muted }}>
                {r.s5.footer}
              </p>
            </>
          )}
          <NextSteps token={token} />
          <p className="mt-3 text-[13px] leading-relaxed lg:mx-auto lg:max-w-3xl lg:text-center" style={{ color: T.muted }}>
            {r.footer}
          </p>
        </section>

        <div className="lg:mx-auto lg:max-w-xl">
          <Actions token={token} />
        </div>
        <p className="mt-6 text-center text-[13px]" style={{ color: T.muted }}>
          {RETAKE_LINE}
        </p>
      </div>
    </div>
  );
}

function ShopButton({ token, className, label = "Get FUYL Complete+ · 10% off" }: { token: string; className?: string; label?: string }) {
  return (
    <a
      href={`/report/${token}/shop?m=report`}
      className={clsx("flex h-14 items-center justify-center rounded-2xl px-4 text-center text-[16px] font-bold text-white transition-opacity hover:opacity-90", className)}
      style={{ background: T.rust }}
      rel="noopener"
    >
      {label}
    </a>
  );
}

/** Closing box on every report: buy FUYL Complete+ or book a free consultation. */
function NextSteps({ token }: { token: string }) {
  return (
    <div className="mx-auto mt-6 rounded-[22px] p-5 text-center lg:max-w-3xl lg:p-8" style={{ background: T.forest }}>
      <p className="text-[20px] font-bold leading-snug text-white lg:text-[24px]">Your next step</p>
      <p className="mx-auto mt-1.5 max-w-xl text-[14px] leading-relaxed text-white/80 lg:text-[15px]">
        Start FUYL Complete+ with your report discount, or talk your report through with a FUYL expert for free.
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <ShopButton token={token} label="Buy FUYL Complete+ · 10% off" />
        <a
          href={`/report/${token}/consult?m=report`}
          className="flex h-14 items-center justify-center rounded-2xl bg-white px-4 text-center text-[16px] font-bold transition-opacity hover:opacity-90"
          style={{ color: T.forest }}
          rel="noopener"
        >
          Book a Free Consultation
        </a>
      </div>
      <p className="mt-3 text-[13px] text-white/60">Your report discount is applied at checkout. The consultation is free, with no obligation.</p>
    </div>
  );
}

/** Sticky bar: jump between sections (the current one is highlighted), plus PDF download. */
function SectionNav({ token }: { token: string }) {
  const [active, setActive] = useState<string>("snapshot");
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => Boolean(e));
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActive(vis.target.id);
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    els.forEach((e) => io.observe(e));
    const onScroll = () => setShown(window.scrollY > 320);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return (
    <nav
      aria-label="Report sections"
      className={clsx(
        "fixed inset-x-0 top-0 z-30 border-b backdrop-blur-md transition-all duration-300",
        shown ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0",
      )}
      style={{ background: "rgba(245,243,238,0.88)", borderColor: T.line }}
    >
      <div className="mx-auto flex max-w-[1150px] items-center gap-3 px-4 py-2.5 lg:px-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.webp" alt="" className="hidden h-7 w-auto lg:block" />
        <div className="-mx-1 flex flex-1 gap-1 overflow-x-auto px-1 lg:justify-center" style={{ scrollbarWidth: "none" }}>
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              aria-current={active === s.id ? "true" : undefined}
              className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
              style={active === s.id ? { background: T.forest, color: "#fff" } : { color: T.muted }}
            >
              {s.label}
            </a>
          ))}
        </div>
        <a href={`/report/${token}/pdf`} className="hidden shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold lg:flex" style={{ borderColor: T.forest, color: T.forest }}>
          <Download className="h-3.5 w-3.5" aria-hidden /> PDF
        </a>
      </div>
    </nav>
  );
}

/** "… brings together 15 ingredients linked …": the number in the accent colour, as in the design. */
function CountLine({ text }: { text: string }) {
  const m = text.match(/^(.*?)(\d+ ingredients)(.*)$/);
  if (!m) return <>{text}</>;
  return (
    <>
      {m[1]}
      <span style={{ color: T.rust }}>{m[2]}</span>
      {m[3]}
    </>
  );
}

function BmiCard({ bmi }: { bmi: NonNullable<Report["s2"]["bmi"]> }) {
  return (
    <Card className="mt-4 lg:mt-3">
      <div className="flex items-baseline justify-between">
        <span className="text-[17px] font-semibold" style={{ color: T.forest }}>
          Your BMI
        </span>
        <span>
          <span className="text-[30px] font-bold" style={{ color: T.forest }}>
            {bmi.value}
          </span>{" "}
          <span className="text-[15px] font-semibold" style={{ color: T.creamInk }}>
            {bmi.band}
          </span>
        </span>
      </div>
      <div className="relative mt-6">
        <span className="absolute -top-4 -ml-[7px] h-0 w-0 border-x-[7px] border-t-[9px] border-x-transparent" style={{ left: `${bmiPosition(bmi.value) * 100}%`, borderTopColor: T.forest }} aria-hidden />
        <div className="flex gap-[3px]">
          {BMI_SCALE.map((b, i) => (
            <div key={b.band} className={clsx("h-2.5", i === 0 && "rounded-l-full", i === BMI_SCALE.length - 1 && "rounded-r-full")} style={{ flex: b.to - b.from, background: b.colour }} />
          ))}
        </div>
        <div className="mt-1.5 flex text-[13px]" style={{ color: T.muted }}>
          {BMI_SCALE.map((b) => (
            <span key={b.band} style={{ flex: b.to - b.from }}>
              {b.label}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-4 text-[16px] leading-relaxed">{bmi.suggestion}</p>
      <p className="mt-2 text-[13px]" style={{ color: T.muted }}>
        {bmi.note}
      </p>
    </Card>
  );
}

function ChipRow({ label, labelColour, items, bg }: { label: string; labelColour: string; items: string[]; bg: string }) {
  return (
    <div className="mt-3 flex gap-3">
      <span className="w-9 shrink-0 pt-1.5 text-[12px] font-semibold uppercase tracking-[0.1em]" style={{ color: labelColour }}>
        {label}
      </span>
      <Chips items={items} bg={bg} className="!mt-0" />
    </div>
  );
}

function Chips({ items, bg, border, className }: { items: string[]; bg: string; border?: boolean; className?: string }) {
  return (
    <div className={clsx("mt-2 flex flex-wrap gap-2", className)}>
      {items.map((t) => (
        <span key={t} className="rounded-xl px-3 py-1.5 text-[14px]" style={{ background: bg, boxShadow: border ? `inset 0 0 0 1px ${T.line}` : undefined }}>
          {t}
        </span>
      ))}
    </div>
  );
}

const Badge = ({ evidence }: { evidence: ReportSupplement["evidence"] }) => (
  <span className="rounded-full px-3 py-1 text-[13px] font-semibold" style={{ background: EVIDENCE_COLOUR[evidence].bg, color: EVIDENCE_COLOUR[evidence].fg }}>
    {evidence}
  </span>
);

function Supp({ x }: { x: ReportSupplement }) {
  return (
    <div className="mt-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[16px] font-semibold" style={{ color: T.forest }}>
          {x.name}
        </span>
        {!x.byConcern && <Badge evidence={x.evidence} />}
      </div>
      {x.byConcern && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[14px]" style={{ color: T.forest }}>
          {x.byConcern.map((c, i) => (
            <span key={c.concern} className="inline-flex items-center gap-1.5">
              <Badge evidence={c.evidence} />
              <span>
                for {c.concern}
                {i < x.byConcern!.length - 1 ? "," : ""}
              </span>
            </span>
          ))}
        </p>
      )}
      <p className="mt-0.5 text-[14px]" style={{ color: T.muted }}>
        {x.note}
      </p>
      {x.alreadyTaking && (
        <p className="mt-1 text-[13px] font-medium" style={{ color: T.sageDeep }}>
          You already take this.
        </p>
      )}
    </div>
  );
}

const Notice = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <p className={clsx("rounded-2xl px-4 py-3 text-[15px] leading-relaxed", className)} style={{ background: T.cream, color: T.creamInk }}>
    {children}
  </p>
);

/** Download PDF, share the score card, delete my data. */
function Actions({ token }: { token: string }) {
  const router = useRouter();
  const [sharing, setSharing] = useState(false);
  const [deleteState, setDeleteState] = useState<"idle" | "confirm" | "busy" | "done" | "error">("idle");
  const [due, setDue] = useState<string | null>(null);

  useEffect(() => {
    // The "Delete my data" link in emails opens the report at #delete; the hash only exists in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.location.hash === "#delete") setDeleteState("confirm");
  }, []);

  async function share() {
    setSharing(true);
    try {
      const res = await fetch(`/report/${token}/card`);
      const blob = await res.blob();
      const file = new File([blob], "my-fuyl-wellness-score.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "My Wellness Score" }).catch(() => {});
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }
    } finally {
      setSharing(false);
    }
  }

  async function del() {
    setDeleteState("busy");
    try {
      const res = await fetch(`/api/std/report/${token}/delete`, { method: "POST", headers: { "Content-Type": "application/json" } });
      const data = (await res.json().catch(() => ({}))) as { dueAt?: string };
      if (!res.ok) throw new Error();
      setDue(data.dueAt ? fmtDate(data.dueAt) : null);
      setDeleteState("done");
    } catch {
      setDeleteState("error");
    }
  }

  const btn = "flex h-12 items-center justify-center gap-2 rounded-2xl border text-[15px] font-semibold";
  return (
    <div className="mt-10 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <a href={`/report/${token}/pdf`} className={btn} style={{ borderColor: T.forest, color: T.forest }}>
          <Download className="h-4 w-4" aria-hidden /> Download PDF
        </a>
        <button type="button" onClick={share} disabled={sharing} className={btn} style={{ borderColor: T.forest, color: T.forest }}>
          <Share2 className="h-4 w-4" aria-hidden /> {sharing ? "Preparing…" : "Share your score"}
        </button>
      </div>
      <button type="button" onClick={() => router.push("/")} className="text-[14px] underline underline-offset-2" style={{ color: T.muted }}>
        Back to home
      </button>
      <div id="delete" className="mt-4 scroll-mt-6 text-center">
        {deleteState === "idle" && (
          <button type="button" onClick={() => setDeleteState("confirm")} className="inline-flex items-center gap-1.5 text-[13px] underline underline-offset-2" style={{ color: T.muted }}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete my data
          </button>
        )}
        {(deleteState === "confirm" || deleteState === "busy" || deleteState === "error") && (
          <Card className="text-left">
            <p className="text-[15px] font-semibold" style={{ color: T.forest }}>
              Delete your data?
            </p>
            <p className="mt-1 text-[14px] leading-relaxed" style={{ color: T.muted }}>
              We will delete your contact details, answers and reports within 30 days. This report link will stop working.
            </p>
            {deleteState === "error" && (
              <p className="mt-2 text-[14px]" style={{ color: T.rust }}>
                That didn&apos;t work. Please try again.
              </p>
            )}
            <div className="mt-3 flex gap-3">
              <button type="button" onClick={del} disabled={deleteState === "busy"} className="h-11 rounded-xl px-4 text-[14px] font-semibold text-white" style={{ background: T.rust }}>
                {deleteState === "busy" ? "Sending…" : "Yes, delete my data"}
              </button>
              <button type="button" onClick={() => setDeleteState("idle")} className="h-11 rounded-xl px-4 text-[14px]" style={{ color: T.muted }}>
                Cancel
              </button>
            </div>
          </Card>
        )}
        {deleteState === "done" && (
          <p className="text-[14px]" style={{ color: T.sageDeep }}>
            Request received. Your data will be deleted{due ? ` by ${due}` : " within 30 days"}.
          </p>
        )}
      </div>
    </div>
  );
}
