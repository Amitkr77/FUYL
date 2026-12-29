"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSafeTransition } from "@/components/use-action";
import { dayMonthLong, inr } from "@/lib/format";
import { bandLabels, matrixProblems, maxScore, rateFor, type ScoreMatrix } from "@/lib/score";
import { cn } from "@/lib/utils";
import { saveMatrix } from "@/server/matrix-actions";

/** Admin → Score matrix: the points per answer and the rate per score band, as on FUYL's sheet. */
export function MatrixEditor({ matrix, boxPrice, canEdit }: { matrix: ScoreMatrix; boxPrice: number; canEdit: boolean }) {
  const [m, setM] = useState<ScoreMatrix>(matrix);
  const [pending, start] = useSafeTransition();
  const dirty = JSON.stringify({ q: m.questions, b: m.bands }) !== JSON.stringify({ q: matrix.questions, b: matrix.bands });
  const problems = matrixProblems(m);
  const bands = [...m.bands].sort((a, b) => a.min - b.min);
  const labels = bandLabels({ ...m, bands });
  const paid = Math.round(boxPrice * 0.9);
  // The highest score possible with each "customers a month" answer: the caps on FUYL's sheet.
  const clients = m.questions.find((q) => q.id === "clients");
  const rest = m.questions.filter((q) => q.id !== "clients").reduce((s, q) => s + Math.max(...q.options.map((o) => o.points)), 0);

  const setOption = (qi: number, oi: number, patch: Partial<{ label: string; points: number }>) =>
    setM((x) => ({ ...x, questions: x.questions.map((q, i) => (i === qi ? { ...q, options: q.options.map((o, j) => (j === oi ? { ...o, ...patch } : o)) } : q)) }));
  const setBand = (i: number, patch: Partial<{ min: number; rate: number }>) => setM((x) => ({ ...x, bands: bands.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));

  const save = () =>
    start(async () => {
      const r = await saveMatrix({ questions: m.questions, bands });
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Saved");
    });

  const num = "h-10 w-20 rounded-lg border border-line bg-white px-2 text-[15px] disabled:bg-transparent disabled:border-transparent";
  return (
    <div className="space-y-8">
      {!canEdit ? <p className="rounded-xl bg-dusk p-4 text-[15px] text-dusk-ink">Only a super admin can change the matrix.</p> : null}

      <section>
        <h2 className="mb-3 text-[20px] font-semibold">Add up the points</h2>
        <div className="overflow-x-auto rounded-[20px] bg-white ring-1 ring-line">
          <table className="w-full min-w-[760px] text-left text-[15px]">
            <thead className="bg-forest text-white">
              <tr>
                <th className="px-5 py-4 font-semibold">What they tell you</th>
                <th className="px-5 py-4 font-semibold">Lowest</th>
                <th className="px-5 py-4 font-semibold">Middle</th>
                <th className="px-5 py-4 font-semibold">Top</th>
              </tr>
            </thead>
            <tbody>
              {m.questions.map((q, qi) => (
                <tr key={q.id} className="border-t border-line align-top">
                  <td className="px-5 py-4">
                    <p className="font-semibold">{q.short}</p>
                    <p className="text-[13px] text-muted-foreground">“{q.question}”</p>
                  </td>
                  {q.options.map((o, oi) => (
                    <td key={oi} className="px-5 py-4">
                      <input aria-label={`${q.short}: answer ${oi + 1}`} disabled={!canEdit} value={o.label} onChange={(e) => setOption(qi, oi, { label: e.target.value })} className="h-10 w-full rounded-lg border border-line bg-white px-2 disabled:border-transparent disabled:bg-transparent" />
                      <label className="mt-2 flex items-center gap-2 text-[14px] text-muted-foreground">
                        <input aria-label={`${q.short}: points for answer ${oi + 1}`} disabled={!canEdit} type="number" min={0} max={20} value={o.points} onChange={(e) => setOption(qi, oi, { points: Number(e.target.value) })} className={num} />
                        points
                      </label>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[14px] text-muted-foreground">Highest possible score: {maxScore(m)}.</p>
      </section>

      <section>
        <h2 className="mb-3 text-[20px] font-semibold">Read off the rate</h2>
        <div className="overflow-x-auto rounded-[20px] bg-white ring-1 ring-line">
          <table className="w-full min-w-[760px] text-left text-[15px]">
            <thead className="bg-forest text-white">
              <tr>
                <th className="px-5 py-4 font-semibold">Score from</th>
                <th className="px-5 py-4 font-semibold">Total score</th>
                <th className="px-5 py-4 font-semibold">Commission per box</th>
                <th className="px-5 py-4 font-semibold">Share of the {inr(paid)} a customer pays</th>
                <th className="px-5 py-4 font-semibold">One daily customer, over a year</th>
                <th className="px-5 py-4 font-semibold">10 daily customers, each month</th>
                {canEdit ? <th className="px-3 py-4" aria-label="Remove" /> : null}
              </tr>
            </thead>
            <tbody>
              {bands.map((b, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="px-5 py-3">
                    <input aria-label={`Band ${i + 1}: lowest score`} disabled={!canEdit || i === 0} type="number" min={0} value={b.min} onChange={(e) => setBand(i, { min: Number(e.target.value) })} className={num} />
                  </td>
                  <td className="px-5 py-3 font-medium">{labels[i]}</td>
                  <td className="px-5 py-3">
                    <span className="inline-flex items-center gap-1 text-[20px] font-semibold">
                      ₹<input aria-label={`Band ${i + 1}: rate per box`} disabled={!canEdit} type="number" min={0} value={b.rate} onChange={(e) => setBand(i, { rate: Number(e.target.value) })} className={cn(num, "text-[18px] font-semibold")} />
                    </span>
                  </td>
                  <td className="px-5 py-3">{paid ? Math.round((b.rate / paid) * 100) : 0}%</td>
                  <td className="px-5 py-3">{inr(b.rate * 2 * 12)}</td>
                  <td className="px-5 py-3">{inr(b.rate * 2 * 10)}</td>
                  {canEdit ? (
                    <td className="px-3 py-3">
                      {i > 0 ? (
                        <button type="button" aria-label={`Remove band ${labels[i]}`} onClick={() => setM((x) => ({ ...x, bands: bands.filter((_, j) => j !== i) }))} className="grid size-9 place-items-center rounded-lg hover:bg-sand">
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {canEdit ? (
          <button type="button" onClick={() => setM((x) => ({ ...x, bands: [...bands, { min: Math.min(maxScore(x), (bands.at(-1)?.min ?? 0) + 1), rate: bands.at(-1)?.rate ?? 150 }] }))} className="mt-3 inline-flex min-h-10 items-center gap-1.5 text-[15px] font-medium text-pine hover:underline">
            <Plus className="size-4" aria-hidden /> Add a band
          </button>
        ) : null}
        <p className="mt-2 text-[14px] text-muted-foreground">The yearly and monthly columns assume 2 boxes a customer a month.</p>
      </section>

      {clients ? (
        <section className="grid gap-4 rounded-[20px] bg-mint/70 p-6 md:grid-cols-3">
          {clients.options.slice(0, 2).map((o) => {
            const top = o.points + rest;
            return (
              <div key={o.label}>
                <p className="text-[17px] font-semibold">{o.label} customers a month</p>
                <p className="text-[15px] text-muted-foreground">
                  The highest possible score is {top}, which is {inr(rateFor(top, { ...m, bands }))} a box.
                </p>
              </div>
            );
          })}
          <div>
            <p className="text-[17px] font-semibold">Review after three months</p>
            <p className="text-[15px] text-muted-foreground">Each new expert&apos;s profile shows a review date three months after approval: compare the rate with their actual orders.</p>
          </div>
        </section>
      ) : null}

      {canEdit ? (
        <div className="flex flex-wrap items-center gap-4">
          <Button size="xl" className="rounded-xl" disabled={pending || !dirty || problems.length > 0} onClick={save}>
            {pending ? "Saving…" : "Save the matrix"}
          </Button>
          {dirty ? (
            <button type="button" onClick={() => setM(matrix)} className="text-[15px] font-medium text-muted-foreground hover:underline">
              Discard changes
            </button>
          ) : null}
          {problems.length ? <p className="text-[15px] font-medium text-ember-ink">{problems[0]}</p> : null}
          <p className="text-[14px] text-muted-foreground">
            Version {matrix.version}
            {matrix.updatedAt ? `, saved ${dayMonthLong(matrix.updatedAt)}` : ", FUYL's starting matrix"}.
          </p>
        </div>
      ) : null}
    </div>
  );
}
