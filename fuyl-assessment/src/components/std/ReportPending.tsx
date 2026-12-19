"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Band } from "@/std/score";
import { BAND_COLOUR, T } from "@/std/theme";
import { Card, Eyebrow, Pill, Ring } from "./StdReport";

/**
 * The score comes from code, so it shows at once; the written sections follow
 * a few seconds later (Report Generator v1, step 4). Polls until they're ready,
 * then reloads the page with the full report.
 */
export function ReportPending({
  token,
  firstName,
  wellness,
  band,
  pillars,
}: {
  token: string;
  firstName: string;
  wellness: number;
  band: Band;
  pillars: { id: string; name: string; score: number; band: Band }[];
}) {
  const router = useRouter();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let stop = false;
    let n = 0;
    const tick = async () => {
      if (stop) return;
      n++;
      if (n === 10) setSlow(true);
      try {
        const r = await fetch(`/api/std/report/${token}`, { cache: "no-store" });
        const d = (await r.json()) as { status?: string };
        if (d.status === "ready") return router.refresh();
      } catch {
        /* keep trying */
      }
      setTimeout(tick, n < 10 ? 2000 : 4000);
    };
    const t = setTimeout(tick, 1500);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [token, router]);

  return (
    <div className="mx-auto w-full max-w-[560px] px-4 pb-16 pt-6 lg:max-w-[1150px] lg:px-8" style={{ color: T.ink }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.webp" alt="FUYL" className="h-12 w-auto" />
      <section className="mt-7">
        <Eyebrow>Your snapshot</Eyebrow>
        <h1 className="mt-2 text-[30px] font-bold leading-[1.12] tracking-tight" style={{ color: T.forest }}>
          {firstName ? `${firstName}, here is your Wellness Score` : "Here is your Wellness Score"}
        </h1>
        <Card className="mt-6 flex flex-col items-center px-6 py-8 text-center">
          <Ring score={wellness} band={band} />
          <Pill band={band} className="mt-5" />
          <p className="mt-5 flex items-center gap-2 text-[15px]" style={{ color: T.muted }} role="status">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
            {slow ? "Almost there, finishing your plan…" : "Writing your personal plan…"}
          </p>
        </Card>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
          {pillars.map((p) => (
            <Card key={p.id}>
              <div className="flex items-baseline justify-between">
                <span className="text-[16px] font-semibold" style={{ color: T.forest }}>
                  {p.name}
                </span>
                <span className="text-[26px] font-bold" style={{ color: T.forest }}>
                  {p.score}
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full" style={{ background: T.track }}>
                <div className="h-1.5 rounded-full" style={{ width: `${p.score}%`, background: BAND_COLOUR[p.band].bar }} />
              </div>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
