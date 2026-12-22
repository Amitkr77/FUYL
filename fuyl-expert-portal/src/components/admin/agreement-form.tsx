"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAction } from "@/components/use-action";
import { publishAgreement } from "@/server/admin-actions";

const field = "w-full rounded-xl border border-line bg-white/70 px-3 text-[15px]";

type Clause = { id: string; label: string };

/** The key points the expert ticks, one box each: add, edit, reorder or remove them. */
function ClauseEditor({ initial }: { initial: Clause[] }) {
  const [rows, setRows] = useState<Clause[]>(initial.length ? initial : [{ id: "", label: "" }]);
  const set = (i: number, label: string) => setRows((r) => r.map((c, k) => (k === i ? { ...c, label } : c)));
  const move = (i: number, d: -1 | 1) =>
    setRows((r) => {
      const j = i + d;
      if (j < 0 || j >= r.length) return r;
      const next = [...r];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const used = new Set(rows.map((r) => r.id).filter(Boolean));
  const idFor = (c: Clause, i: number) => {
    if (c.id) return c.id;
    let n = i + 1;
    while (used.has(`point_${n}`)) n++;
    used.add(`point_${n}`);
    return `point_${n}`;
  };
  const value = rows
    .filter((c) => c.label.trim())
    .map((c, i) => `${idFor(c, i)}: ${c.label.trim().replace(/\s*\n\s*/g, " ")}`)
    .join("\n");
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-[14px] text-muted-foreground">Key points the expert ticks to agree (in this order)</legend>
      <input type="hidden" name="clauses" value={value} />
      <ol className="space-y-2">
        {rows.map((c, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className="mt-2.5 w-6 shrink-0 text-right text-[14px] text-muted-foreground tabular-nums">{i + 1}.</span>
            <textarea
              value={c.label}
              onChange={(e) => set(i, e.target.value)}
              rows={2}
              maxLength={400}
              aria-label={`Point ${i + 1}`}
              className={`${field} min-w-0 flex-1 py-2 leading-snug`}
              placeholder="For example: I'll disclose that I'm a paid FUYL partner when I recommend FUYL products."
            />
            <div className="flex shrink-0 flex-col gap-1">
              <Button type="button" size="sm" variant="ghost" aria-label={`Move point ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </Button>
              <Button type="button" size="sm" variant="ghost" aria-label={`Move point ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                ↓
              </Button>
            </div>
            <Button type="button" size="sm" variant="ghost" aria-label={`Remove point ${i + 1}`} disabled={rows.length <= 1} onClick={() => setRows((r) => r.filter((_, k) => k !== i))}>
              ✕
            </Button>
          </li>
        ))}
      </ol>
      <Button type="button" size="sm" variant="outline" onClick={() => setRows((r) => [...r, { id: "", label: "" }])}>
        Add a point
      </Button>
    </fieldset>
  );
}

/** Publish a new agreement version, prefilled from the latest one. */
export function PublishAgreement({ latest }: { latest?: { id: string; title: string; body: string; clauses: { id: string; label: string }[] } }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  const next = latest ? latest.id.replace(/(\d+)$/, (n) => String(Number(n) + 1)) : "v1";
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        Publish new version
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Publish a new agreement</DialogTitle>
            <DialogDescription>
              Every active expert is emailed and asked to accept it with an OTP. Their payouts wait until they do. Have legal review the text first.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              if (!window.confirm(`Publish ${fd.get("version")} and ask every expert to accept it?`)) return;
              run(() => publishAgreement(fd), () => setOpen(false));
            }}
          >
            <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
              <label className="text-[14px]">
                <span className="mb-1 block text-muted-foreground">Version</span>
                <input name="version" defaultValue={next} className={`${field} h-11`} required pattern="v\d+(\.\d+)?" />
              </label>
              <label className="text-[14px]">
                <span className="mb-1 block text-muted-foreground">Title</span>
                <input name="title" defaultValue={latest?.title ?? "FUYL Expert Partner Agreement"} className={`${field} h-11`} required />
              </label>
            </div>
            <ClauseEditor initial={latest?.clauses ?? []} />
            <label className="block text-[14px]">
              <span className="mb-1 block text-muted-foreground">Full text</span>
              <textarea name="body" rows={14} defaultValue={latest?.body} className={`${field} py-2 font-mono text-[13px]`} required minLength={200} />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                Publish
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
