"use client";

import { Plus, X } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useAction } from "@/components/use-action";
import type { Availability, DateOverride, TimeWindow, Weekday } from "@/lib/domain/types";
import { dayMonth } from "@/lib/format";
import { cn } from "@/lib/utils";
import { addOverride, addWindow, removeOverride, removeWindow, saveRules, setAccepting } from "@/server/actions";

/** Set by the admin panel so these editors change an expert's availability on their behalf. */
const Target = createContext<string | undefined>(undefined);
export function AvailabilityTarget({ expertId, children }: { expertId: string; children: React.ReactNode }) {
  return <Target value={expertId}>{children}</Target>;
}

const DAY_NAME = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** 06:00 … 22:00 every 30 minutes. */
const TIMES = Array.from({ length: 33 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

const selectCls = "w-full [&_select]:h-12 [&_select]:rounded-xl [&_select]:bg-white [&_select]:pl-4 [&_select]:text-[16px]";

export function AcceptingToggle({ accepting }: { accepting: boolean }) {
  const { pending, run } = useAction();
  const target = useContext(Target);
  return (
    <label className="flex cursor-pointer items-center gap-3 glass rounded-[20px] px-5 py-4 text-[17px] font-medium">
      <Checkbox
        className="size-6 rounded-md"
        checked={accepting}
        disabled={pending}
        onCheckedChange={(v) => run(() => setAccepting(Boolean(v), target))}
      />
      Accepting Free Consultations
    </label>
  );
}

function TimeRangeFields({ start, end, setStart, setEnd }: { start: string; end: string; setStart: (v: string) => void; setEnd: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-2">
        <Label htmlFor="from-time">From</Label>
        <NativeSelect id="from-time" className={selectCls} value={start} onChange={(e) => setStart(e.target.value)}>
          {TIMES.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {t}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-2">
        <Label htmlFor="to-time">To</Label>
        <NativeSelect id="to-time" className={selectCls} value={end} onChange={(e) => setEnd(e.target.value)}>
          {TIMES.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {t}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </div>
  );
}

export function WeeklySchedule({ week }: { week: { day: Weekday; windows: TimeWindow[]; slots: number }[] }) {
  const [adding, setAdding] = useState<Weekday | null>(null);
  const [start, setStart] = useState("10:00");
  const [end, setEnd] = useState("13:00");
  const { pending, run } = useAction();
  const target = useContext(Target);

  return (
    <>
      <ul className="divide-y divide-line">
        {week.map(({ day, windows, slots }) => (
          <li key={day} className="flex flex-wrap items-center gap-3 py-4 sm:flex-nowrap">
            <span className={cn("w-14 text-[17px] font-semibold", !windows.length && "text-muted-foreground")}>{DAY_NAME[day]}</span>
            <div className="flex flex-1 flex-wrap items-center gap-3">
              {windows.length === 0 ? <span className="text-muted-foreground">Unavailable</span> : null}
              {windows.map((w) => (
                <span key={w.start} className="group inline-flex h-12 items-center gap-1 rounded-xl bg-mint pr-1 pl-4 text-[16px] font-semibold whitespace-nowrap text-mint-ink tabular">
                  {w.start} – {w.end}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => removeWindow(day, w.start, target))}
                    className="grid size-10 place-items-center rounded-lg text-mint-ink/60 hover:bg-white/70 hover:text-rose-ink"
                    aria-label={`Remove ${DAY_NAME[day]} ${w.start} to ${w.end}`}
                  >
                    <X className="size-4" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => setAdding(day)}
                className="inline-flex h-12 items-center gap-1.5 rounded-xl border-2 border-dashed border-sage px-4 text-[16px] font-semibold text-pine hover:bg-mint/50"
              >
                <Plus className="size-4" aria-hidden /> Add hours
              </button>
            </div>
            {slots ? <span className="ml-auto text-[15px] text-muted-foreground">{slots} slots</span> : null}
          </li>
        ))}
      </ul>

      <Dialog open={adding !== null} onOpenChange={(o) => !o && setAdding(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add hours on {adding !== null ? DAY_NAME[adding] : ""}</DialogTitle>
            <DialogDescription>Times are in IST. We cut this window into 20-minute slots.</DialogDescription>
          </DialogHeader>
          <TimeRangeFields start={start} end={end} setStart={setStart} setEnd={setEnd} />
          <DialogFooter>
            <Button
              size="xl"
              disabled={pending}
              onClick={() => adding !== null && run(() => addWindow(adding, start, end, target), () => setAdding(null))}
            >
              Add hours
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function BookingRules({ rules }: { rules: Availability["rules"] }) {
  const { pending, run } = useAction();
  const target = useContext(Target);
  const field = (label: string, id: string, value: number, options: [number, string][], key: keyof Availability["rules"]) => (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-[15px]">
        {label}
      </Label>
      <NativeSelect
        id={id}
        className={selectCls}
        value={String(value)}
        disabled={pending}
        onChange={(e) => run(() => saveRules({ [key]: Number(e.target.value) }, target))}
      >
        {options.map(([v, l]) => (
          <NativeSelectOption key={v} value={v}>
            {l}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-5">
      {field("Gap between calls", "buffer", rules.bufferMinutes, [[0, "No gap"], [5, "5 minutes"], [10, "10 minutes"]], "bufferMinutes")}
      {field("Max per day", "max", rules.maxPerDay, Array.from({ length: 12 }, (_, i) => [i + 1, String(i + 1)] as [number, string]), "maxPerDay")}
      {field("Minimum notice", "notice", rules.minNoticeHours, [[2, "2 hours"], [6, "6 hours"], [12, "12 hours"], [24, "24 hours"], [48, "48 hours"]], "minNoticeHours")}
      {field("Book up to", "horizon", rules.horizonDays, [[7, "7 days ahead"], [14, "14 days ahead"], [21, "21 days ahead"], [30, "30 days ahead"]], "horizonDays")}
    </div>
  );
}

function overrideRange(o: DateOverride) {
  if (o.from === o.to) {
    const d = new Date(`${o.from}T12:00:00+05:30`);
    return `${d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" })} ${dayMonth(d)}`;
  }
  const a = dayMonth(new Date(`${o.from}T12:00:00+05:30`));
  const b = dayMonth(new Date(`${o.to}T12:00:00+05:30`));
  const [ad, am] = a.split(" ");
  const [bd, bm] = b.split(" ");
  return am === bm ? `${ad} – ${bd} ${bm}` : `${a} – ${b}`;
}

export function Overrides({ overrides, today }: { overrides: DateOverride[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"blocked" | "extra">("blocked");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [start, setStart] = useState("10:00");
  const [end, setEnd] = useState("12:00");
  const [note, setNote] = useState("");
  const { pending, run } = useAction();
  const target = useContext(Target);

  const upcoming = overrides.filter((o) => o.to >= today);

  return (
    <>
      <ul className="space-y-3">
        {upcoming.length === 0 ? <li className="text-muted-foreground">No days off or extra hours coming up.</li> : null}
        {upcoming.map((o) => (
          <li key={o.id} className="group flex items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3.5">
            <span className="text-[16px] font-semibold">{overrideRange(o)}</span>
            <span className="flex items-center gap-2 text-[15px] text-muted-foreground">
              {o.kind === "blocked"
                ? `Blocked${o.note ? ` · ${o.note}` : ""}`
                : `Extra · ${o.windows.map((w) => `${w.start} – ${w.end}`).join(", ")}`}
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => removeOverride(o.id, target))}
                className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-white hover:text-rose-ink lg:size-8"
                aria-label="Remove"
              >
                <X className="size-4" />
              </button>
            </span>
          </li>
        ))}
      </ul>
      <Button variant="outline" size="xl" className="mt-4 h-14 w-full rounded-xl border border-forest/25 text-[16px]" onClick={() => setOpen(true)}>
        Add a date
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Days off or extra hours</DialogTitle>
            <DialogDescription>Block days for leave, travel or camps, or open extra hours on a date.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
            {(["blocked", "extra"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={cn("h-10 rounded-lg text-[15px] font-semibold", kind === k ? "bg-white/70 shadow-sm" : "text-muted-foreground")}
              >
                {k === "blocked" ? "Block days" : "Extra hours"}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="ov-from">From</Label>
              <Input id="ov-from" type="date" min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} className="h-12 rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ov-to">To</Label>
              <Input id="ov-to" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} className="h-12 rounded-xl" />
            </div>
          </div>
          {kind === "extra" ? <TimeRangeFields start={start} end={end} setStart={setStart} setEnd={setEnd} /> : null}
          <div className="space-y-2">
            <Label htmlFor="ov-note">Note (optional)</Label>
            <Input id="ov-note" value={note} maxLength={60} placeholder={kind === "blocked" ? "e.g. travel" : "e.g. health camp"} onChange={(e) => setNote(e.target.value)} className="h-12 rounded-xl" />
          </div>
          <DialogFooter>
            <Button
              size="xl"
              disabled={pending}
              onClick={() =>
                run(
                  () => addOverride(kind === "blocked" ? { kind, from, to, note } : { kind, from, to, start, end, note }, target),
                  () => setOpen(false),
                )
              }
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
