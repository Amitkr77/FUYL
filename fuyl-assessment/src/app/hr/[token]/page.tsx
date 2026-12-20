import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connectDB } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { SUPPORT } from "@/std/rules/copy";
import { Company } from "@/models/std";
import { HR_MIN_COMPLETIONS, HR_MIN_ROW, hrView } from "@/std/admin";
import { BAND_COLOUR, T } from "@/std/theme";
import { band } from "@/std/score";
import { Card, Eyebrow } from "@/components/std/StdReport";

export const metadata: Metadata = { title: "Team wellness", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * HR company page (Admin Dashboard and B2B View v1, section 4): group totals
 * only. Privacy rules fixed in code: shown from 5 completions; any row under 3
 * people hidden; never names, numbers, emails, reports, BMI or safety flags.
 */
export default async function HrPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) notFound();
  await connectDB();
  const company = await Company.findOne({ hrTokenHash: sha256(token), hrEnabled: true }).lean();
  if (!company) notFound();
  const v = await hrView(company.code);

  return (
    <main className="relative z-10 min-h-dvh" style={{ background: T.bg, color: T.ink }}>
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8">
        <header className="flex items-start justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.webp" alt="FUYL" className="h-12 w-auto" />
          <p className="text-right text-sm" style={{ color: T.muted }}>
            Team wellness
            <br />
            {company.name}
          </p>
        </header>
        {!v.ok ? (
          <Card className="mt-8 text-center">
            <p className="text-[18px] font-semibold" style={{ color: T.forest }}>
              Results appear once {HR_MIN_COMPLETIONS} people have taken the assessment.
            </p>
            <p className="mt-2 text-[15px]" style={{ color: T.muted }}>
              {v.n} so far. This keeps everyone&apos;s answers private.
            </p>
          </Card>
        ) : (
          <>
            <section className="mt-8">
              <Eyebrow>Your team at a glance</Eyebrow>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Card>
                  <p className="text-[13px]" style={{ color: T.muted }}>
                    Participants
                  </p>
                  <p className="text-[30px] font-bold" style={{ color: T.forest }}>
                    {v.n}
                  </p>
                  <p className="text-[13px]" style={{ color: T.muted }}>
                    {Math.round((v.n / v.started) * 100)}% of those who started finished
                  </p>
                </Card>
                <Card>
                  <p className="text-[13px]" style={{ color: T.muted }}>
                    Average Wellness Score
                  </p>
                  <p className="text-[30px] font-bold" style={{ color: T.forest }}>
                    {v.avg}
                  </p>
                  <p className="text-[13px] font-medium" style={{ color: BAND_COLOUR[band(v.avg)].fg }}>
                    {band(v.avg)}
                  </p>
                </Card>
                <Card>
                  <p className="text-[13px]" style={{ color: T.muted }}>
                    Score bands
                  </p>
                  <ul className="mt-1 text-[14px]">
                    {v.bands.map((b) => (
                      <li key={b.key} className="flex justify-between">
                        <span>{b.label}</span>
                        <span className="tabular-nums">{b.n}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>
            </section>

            <section className="mt-10">
              <Eyebrow>Six pillars</Eyebrow>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {v.pillars.map((p) => {
                  const c = BAND_COLOUR[band(p.avg)];
                  const weak = v.weakest.includes(p.id);
                  return (
                    <Card key={p.id} style={weak ? { boxShadow: `inset 0 0 0 2px ${T.rust}` } : undefined}>
                      <div className="flex items-baseline justify-between">
                        <span className="font-semibold" style={{ color: T.forest }}>
                          {p.name}
                        </span>
                        <span className="text-[24px] font-bold" style={{ color: T.forest }}>
                          {p.avg}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 rounded-full" style={{ background: T.track }}>
                        <div className="h-1.5 rounded-full" style={{ width: `${p.avg}%`, background: c.bar }} />
                      </div>
                      {weak && (
                        <p className="mt-2 text-[12px] font-semibold" style={{ color: T.rust }}>
                          Focus area for the team
                        </p>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>

            <section className="mt-10 grid gap-3 sm:grid-cols-2">
              <Card>
                <p className="font-semibold" style={{ color: T.forest }}>
                  Top priority areas
                </p>
                <ul className="mt-2 space-y-1 text-[14px]">
                  {v.priorities.length ? (
                    v.priorities.map((r) => (
                      <li key={r.key} className="flex justify-between">
                        <span>{r.label}</span>
                        <span className="tabular-nums">{r.n}</span>
                      </li>
                    ))
                  ) : (
                    <li style={{ color: T.muted }}>Not enough answers yet.</li>
                  )}
                </ul>
              </Card>
              <Card>
                <p className="font-semibold" style={{ color: T.forest }}>
                  Top concerns
                </p>
                <ul className="mt-2 space-y-1 text-[14px]">
                  {v.concerns.length ? (
                    v.concerns.map((r) => (
                      <li key={r.key} className="flex justify-between gap-3">
                        <span>{r.label}</span>
                        <span className="tabular-nums">{r.n}</span>
                      </li>
                    ))
                  ) : (
                    <li style={{ color: T.muted }}>Not enough answers yet.</li>
                  )}
                </ul>
              </Card>
            </section>

            <section className="mt-10">
              <Eyebrow>Three team actions</Eyebrow>
              <div className="mt-3 flex flex-col gap-3">
                {v.actions.map((a, i) => (
                  <Card key={a.pillar}>
                    <p className="text-[13px] font-semibold uppercase tracking-[0.1em]" style={{ color: T.muted }}>
                      {i + 1} · {a.pillar}
                    </p>
                    <p className="mt-1 text-[16px]">{a.action}</p>
                  </Card>
                ))}
              </div>
            </section>

            <div className="mt-10 rounded-[22px] px-6 py-6" style={{ background: T.forest }}>
              <p className="text-[18px] font-bold text-white">FUYL Complete+ for your team</p>
              <p className="mt-2 text-[15px] leading-relaxed text-white/80">
                One daily sachet that brings together nutrients linked to the areas your team cares about. For a group order, write to{" "}
                <a href={`mailto:${SUPPORT.email}`} className="underline">
                  {SUPPORT.email}
                </a>
                .
              </p>
            </div>
          </>
        )}
        <p className="mt-8 text-[13px] leading-relaxed" style={{ color: T.muted }}>
          Group totals only. Rows with fewer than {HR_MIN_ROW} people are hidden, and no one&apos;s answers, report, BMI or health details are ever shown here.
        </p>
      </div>
    </main>
  );
}
