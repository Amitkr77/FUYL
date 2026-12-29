"use client";

import type { ProductId } from "@/lib/products";

import { CheckCircle2, ChevronDown, Pencil, Printer, RotateCcw, ThumbsUp } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CommissionTable } from "@/components/commercials";
import { BLANK, ProductBlock, SharedTermsFields } from "@/components/commercials-fields";
import { useSafeTransition } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { planProducts } from "@/lib/commission";
import type { CommissionPlan } from "@/lib/domain/types";
import { dayMonthLong } from "@/lib/format";
import { planChanges } from "@/lib/plan-text";
import { PRODUCTS } from "@/lib/products";
import { cn } from "@/lib/utils";
import type { AgreementView } from "@/server/queries";
import { acceptAgreement, resetMyAgreementText, resetMyCommercials, saveMyAgreementText, saveMyCommercials, sendAgreementOtp } from "@/server/signup-actions";
import { CommissionWizard } from "./commission-wizard";
import { HowYouEarn } from "./how-you-earn";
import { StepCard } from "./steps";

type Tone = "neutral" | "proposed" | "done";

const PILL: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  proposed: "bg-dusk text-dusk-ink",
  done: "bg-mint text-mint-ink",
};

/** One numbered part of the step. */
function Part({ n, id, title, pill, tone = "neutral", intro, children }: { n: number; id?: string; title: string; pill?: string; tone?: Tone; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-2xl border border-line bg-white/55 p-4 sm:p-6" aria-labelledby={`part-${n}`}>
      <div className="flex flex-wrap items-start gap-3">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-[15px] font-semibold", tone === "done" ? "bg-mint text-mint-ink" : "bg-forest text-white")}>
          {tone === "done" ? <CheckCircle2 className="size-5" aria-hidden /> : n}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 id={`part-${n}`} className="text-[19px] font-semibold">
              {title}
            </h3>
            {pill ? <span className={cn("rounded-full px-3 py-0.5 text-[13px] font-medium", PILL[tone])}>{pill}</span> : null}
          </div>
          {intro ? <p className="mt-1 max-w-3xl text-[15px] text-muted-foreground">{intro}</p> : null}
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Changes({ title, items, children }: { title: string; items: string[]; children?: React.ReactNode }) {
  return (
    <div className="mb-5 rounded-xl bg-dusk/60 p-4 text-[15px] text-dusk-ink">
      <p className="font-semibold">{title}</p>
      {items.length ? (
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {items.map((c) => (
            <li key={c} className="flex gap-2">
              <span aria-hidden>•</span>
              {c}
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </div>
  );
}

/* ------------------------------ Commission -------------------------------- */

function CommissionPart({
  plan,
  standard,
  tds,
  editable,
  accepted,
  onSaved,
  onEditing,
  onHappy,
}: {
  plan: CommissionPlan | null;
  standard: CommissionPlan | null;
  tds: { percent: number; threshold: number };
  editable: boolean;
  accepted: boolean;
  onSaved?: () => void;
  onEditing?: (on: boolean) => void;
  onHappy?: () => void;
}) {
  const [editing, setEditingState] = useState(false);
  const [happy, setHappy] = useState(false);
  const setEditing = (on: boolean) => {
    setEditingState(on);
    onEditing?.(on);
  };
  const [pending, start] = useSafeTransition();
  const p = plan ?? standard ?? { ...BLANK, id: "", version: 1 };
  const own = Boolean(plan?.customFor);
  // Their own terms: asked for by them, or set for them by FUYL from the admin panel.
  const byFuyl = own && Boolean(plan?.adjustedAt) && !plan?.proposedAt;
  const changes = own && standard ? planChanges(standard, p) : [];
  const blocks = planProducts(p);
  const none = !plan && !standard;
  const decided = happy || own || accepted;

  const reset = () =>
    start(async () => {
      if (accepted && !window.confirm("Go back to FUYL's standard terms? You'll need to accept again.")) return;
      const r = await resetMyCommercials();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Done");
      onSaved?.();
    });

  return (
    <Part
      n={1}
      title="How you earn"
      pill={!editable ? undefined : byFuyl ? "Set by FUYL for you" : own ? "Terms you asked for · FUYL reviews them" : "FUYL's standard terms"}
      tone={own ? "proposed" : decided && editable ? "done" : "neutral"}
      intro={editing ? "Change any value to ask for different terms. FUYL reviews your request with your application and approves it or gets back to you." : undefined}
    >
      {editing && editable ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            start(async () => {
              const r = await saveMyCommercials(fd);
              if (!r.ok) return void toast.error(r.error);
              toast.success(r.message ?? "Saved");
              setEditing(false);
              onSaved?.();
            });
          }}
        >
          {accepted ? <p className="rounded-xl bg-ember-wash p-3 text-[15px] text-ember-ink">You&apos;ve accepted already. Sending a change means you accept again.</p> : null}
          <div className="grid gap-4 lg:grid-cols-2">
            {PRODUCTS.map((x) => (
              <ProductBlock key={x.id} id={x.id} name={x.name} initial={blocks.find((b) => b.product === x.id)} />
            ))}
          </div>
          <SharedTermsFields plan={p} />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="xl" disabled={pending} className="rounded-xl">
              {pending ? "Sending…" : "Send my request"}
            </Button>
            <Button type="button" variant="outline" size="xl" disabled={pending} onClick={() => setEditing(false)} className="rounded-xl">
              Cancel
            </Button>
          </div>
        </form>
      ) : none ? (
        <p className="rounded-xl bg-muted/70 p-4 text-[15px]">FUYL hasn&apos;t set its standard terms yet. Tell FUYL what you&apos;d like and it reviews your request.</p>
      ) : (
        <>
          {byFuyl ? (
            <Changes title="FUYL changed your commission" items={changes}>
              {!accepted ? <p className="mt-2">Check the terms below. If they work for you, accept them in part 3.</p> : null}
            </Changes>
          ) : own ? (
            <Changes title="What you asked to change" items={changes}>
              {!changes.length ? <p className="mt-1">These match FUYL&apos;s standard terms.</p> : null}
            </Changes>
          ) : null}
          <HowYouEarn plan={p} tds={tds} />
          <details className="group mt-5">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg text-[15px] font-medium text-pine hover:underline [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
              See the exact terms as a table
            </summary>
            <div className="mt-4">
              <CommissionTable plan={p} tds={tds} />
            </div>
          </details>

          {editable ? (
            !decided ? (
              <div className="mt-6 rounded-2xl bg-mint/45 p-5">
                <p className="text-[17px] font-semibold">Are these terms OK for you?</p>
                <p className="mt-1 text-[15px] text-muted-foreground">Most experts accept FUYL&apos;s standard terms. You can also ask for different ones; FUYL reviews your request.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    type="button"
                    size="xl"
                    className="h-12 rounded-xl px-5"
                    onClick={() => {
                      setHappy(true);
                      onHappy?.();
                    }}
                  >
                    <ThumbsUp className="size-4" aria-hidden />
                    Yes, these work for me
                  </Button>
                  <Button type="button" variant="outline" size="xl" onClick={() => setEditing(true)} className="h-12 rounded-xl border border-forest/25 px-5">
                    <Pencil className="size-4" aria-hidden />
                    I&apos;d like different terms
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px]">
                {!own ? (
                  <span className="inline-flex items-center gap-2 text-mint-ink">
                    <CheckCircle2 className="size-4" aria-hidden /> You&apos;re going with FUYL&apos;s standard terms.
                  </span>
                ) : null}
                <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-10 items-center gap-1.5 font-medium text-pine hover:underline">
                  <Pencil className="size-4" aria-hidden />
                  {own ? "Change my request" : "I'd like different terms"}
                </button>
                {own && standard ? (
                  <button type="button" disabled={pending} onClick={reset} className="inline-flex min-h-10 items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground hover:underline">
                    <RotateCcw className="size-4" aria-hidden />
                    Use FUYL&apos;s standard terms
                  </button>
                ) : null}
              </div>
            )
          ) : null}
        </>
      )}
    </Part>
  );
}

/* ------------------------------- Agreement -------------------------------- */

function FullAgreement({
  agreement,
  own,
  stale,
  editable,
  accepted,
  onSaved,
  onEditing,
}: {
  agreement: AgreementView;
  own?: string;
  /** They reworded an earlier version, which no longer applies. */
  stale?: boolean;
  editable: boolean;
  accepted: boolean;
  onSaved?: () => void;
  onEditing?: (on: boolean) => void;
}) {
  const [editing, setEditingState] = useState(false);
  const setEditing = (on: boolean) => {
    setEditingState(on);
    onEditing?.(on);
  };
  const shown = own ?? agreement.body;
  const [text, setText] = useState(shown);
  const [pending, start] = useSafeTransition();

  const save = () =>
    start(async () => {
      const r = await saveMyAgreementText(text);
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Saved");
      setEditing(false);
      onSaved?.();
    });
  const reset = () =>
    start(async () => {
      if (accepted && !window.confirm("Use FUYL's wording? You'll need to accept again.")) return;
      const r = await resetMyAgreementText();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Done");
      onSaved?.();
    });

  return (
    <section aria-label={agreement.title} className="mb-5 rounded-xl border border-line bg-white/60">
      <div className="flex flex-wrap items-center gap-2 px-3 py-3 sm:px-5 sm:py-3.5">
        <h3 className="text-[16px] font-medium">{agreement.title}</h3>
        {own ? <span className="rounded-full bg-dusk px-2.5 py-0.5 text-[13px] text-dusk-ink">With your wording changes</span> : null}
      </div>
      <div className="border-t border-line p-3 sm:p-5">
        {editing && editable ? (
          <div className="space-y-3">
            <p className="text-[15px] text-muted-foreground">Change the wording you&apos;d like FUYL to consider. FUYL reviews it with your application. The points you tick stay as they are.</p>
            {accepted ? <p className="rounded-xl bg-ember-wash p-3 text-[15px] text-ember-ink">You&apos;ve accepted already. Sending a change means you accept again.</p> : null}
            <Textarea aria-label="Agreement text" value={text} onChange={(e) => setText(e.target.value)} rows={18} maxLength={30000} className="bg-white/90 text-[15px] leading-relaxed" />
            <div className="flex flex-wrap gap-3">
              <Button type="button" size="xl" disabled={pending} onClick={save} className="rounded-xl">
                {pending ? "Sending…" : "Send my wording"}
              </Button>
              <Button type="button" variant="outline" size="xl" disabled={pending} onClick={() => setEditing(false)} className="rounded-xl">
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <>
            {stale && editable ? (
              <p className="mb-4 rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">
                FUYL updated the agreement since you changed the wording, so your earlier changes no longer apply. This is the new text; ask again if you still want changes.
              </p>
            ) : null}
            <div className="rounded-xl bg-white/80 p-4 text-[15px] leading-relaxed break-words whitespace-pre-line sm:p-5" aria-label="Agreement text">
              {shown}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px]">
              <a href={`/agreement/${encodeURIComponent(agreement.version)}`} target="_blank" rel="noopener" className="inline-flex min-h-10 items-center gap-1.5 font-medium text-pine hover:underline">
                <Printer className="size-4" aria-hidden /> Print or save as PDF
              </a>
              {editable ? (
                <button
                  type="button"
                  onClick={() => {
                    setText(shown);
                    setEditing(true);
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 text-left font-medium text-muted-foreground hover:text-foreground hover:underline"
                >
                  <Pencil className="size-4" aria-hidden />
                  {own ? "Change my wording" : "Ask for a change to the wording"}
                </button>
              ) : null}
              {editable && own ? (
                <button type="button" disabled={pending} onClick={reset} className="inline-flex min-h-10 items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground hover:underline">
                  <RotateCcw className="size-4" aria-hidden />
                  Use FUYL&apos;s wording
                </button>
              ) : null}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/* --------------------------------- Step ----------------------------------- */

export function AgreementStep({
  agreement,
  plan,
  standard = null,
  prices,
  commissionSlot,
  signup = false,
  agreementText,
  acceptedVersion,
  acceptedAt,
  acceptedNote,
  fullName,
  phoneMasked,
  locked,
  onAccepted,
  onContinue,
  termsAccepted = true,
}: {
  agreement: AgreementView;
  plan: CommissionPlan | null;
  /** FUYL's standard plan, to show what changed. */
  standard?: CommissionPlan | null;
  /** Shop prices, for the worked examples while signing up. */
  prices?: Record<ProductId, number>;
  /** The offer flow: its own commission screen replaces part 1, and the rules and accept parts follow. */
  commissionSlot?: React.ReactNode;
  /** During signup: the expert can ask for different commission and agreement wording. */
  signup?: boolean;
  /** The expert's own wording of the agreement text, if they edited it. */
  agreementText?: { body: string; basedOn: string };
  /** False when the terms changed since they accepted. */
  termsAccepted?: boolean;
  acceptedVersion?: string;
  acceptedAt?: string;
  /** What the expert wrote for FUYL when they accepted. */
  acceptedNote?: string;
  fullName: string;
  phoneMasked: string;
  locked: boolean;
  onAccepted?: () => void;
  /** During signup: go on to the next step once accepted. */
  onContinue?: () => void;
}) {
  // Every key point starts ticked; the expert can untick one, which stops them accepting.
  const [ticked, setTicked] = useState<string[]>(() => agreement.clauses.map((c) => c.id));
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [editingParts, setEditingParts] = useState<string[]>([]);
  const [pending, start] = useSafeTransition();
  const codeInput = useRef<HTMLInputElement>(null);
  const editable = signup && !locked;
  const editing = editingParts.length > 0;
  // Leaves the state alone when nothing changes, so a child can report on every render.
  const trackEditing = (part: string) => (on: boolean) => setEditingParts((x) => (on === x.includes(part) ? x : on ? [...x, part] : x.filter((y) => y !== part)));
  const own = signup && agreementText?.basedOn === agreement.version ? agreementText.body : undefined;
  const staleWording = Boolean(signup && agreementText && agreementText.basedOn !== agreement.version);
  const current = acceptedVersion === agreement.version && termsAccepted;
  const count = agreement.clauses.filter((c) => ticked.includes(c.id)).length;
  const all = count === agreement.clauses.length;
  const asked = Boolean(plan?.customFor && plan.proposedAt) || Boolean(own);

  const send = () =>
    start(async () => {
      const r = await sendAgreementOtp();
      if (!r.ok) return void toast.error(r.error);
      setSent(true);
      toast.success(r.devCode ? `Code sent. Dev code: ${r.devCode}` : (r.message ?? "Code sent"));
      setTimeout(() => codeInput.current?.focus(), 50);
    });
  const accept = () =>
    start(async () => {
      const r = await acceptAgreement({
        version: agreement.version,
        clauses: ticked,
        code,
        // Older plans may still carry their own terms; the expert accepts them with the agreement.
        termsVersion: plan?.terms?.trim() ? (plan.termsVersion ?? 1) : undefined,
        comments: { note },
        // What was on screen, so the server can refuse if it changed in another tab.
        planId: plan?.id ?? standard?.id,
        planVersion: (plan ?? standard)?.version,
        text: own ?? agreement.body,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Agreement accepted");
      setCode("");
      setTicked(agreement.clauses.map((c) => c.id));
      setSent(false);
      setNote("");
      onAccepted?.();
    });

  return (
    <StepCard
      title={commissionSlot ? "Your offer and agreement" : "Agreement and commercials"}
      intro={
        commissionSlot
          ? "What you earn with FUYL, worked out from your practice, and the rules you agree to."
          : signup
            ? "This is your deal with FUYL: what you earn, and the rules you agree to. It takes about two minutes. Your progress is saved as you go."
            : "Check what you earn and the rules, then accept."
      }
    >
      <div className="space-y-5">
        {commissionSlot ? (
          commissionSlot
        ) : editable && prices ? (
          <Part
            n={1}
            title="How you earn"
            tone={plan?.customFor ? "proposed" : "neutral"}
            pill={plan?.customFor ? (plan.adjustedAt && !plan.proposedAt ? "Set by FUYL for you" : "Your answers · FUYL reviews them") : "FUYL's standard terms"}
            intro="A few short questions about how FUYL pays you. Each one starts on FUYL's standard answer: press Next to keep it, or change it."
          >
            <CommissionWizard
              plan={plan}
              standard={standard}
              prices={prices}
              tds={agreement.tds}
              accepted={Boolean(acceptedVersion)}
              onSaved={onAccepted}
              onEditing={trackEditing("commission")}
              onDone={() => document.getElementById("agreement-rules")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            />
          </Part>
        ) : (
        <CommissionPart
          plan={plan}
          standard={standard}
          tds={agreement.tds}
          editable={editable}
          accepted={Boolean(acceptedVersion)}
          onSaved={onAccepted}
          onEditing={trackEditing("commission")}
          onHappy={() => document.getElementById("agreement-rules")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        />
        )}

        <Part
          n={commissionSlot ? 1 : 2}
          id="agreement-rules"
          title="The rules you agree to"
          tone={current ? "done" : "neutral"}
          pill={current ? "Agreed" : locked ? undefined : `${count} of ${agreement.clauses.length} ticked`}
          intro={current || locked ? undefined : "Read the agreement. The key points below are already ticked to show you agree. If you don't agree with one, untick it and ask FUYL about it; all of them need to be ticked to accept."}
        >
          <details className="group" data-testid="rules-dropdown" open={!commissionSlot}>
            <summary className={cn("flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl border border-line bg-white px-5 py-3 text-[17px] font-medium hover:border-sage [&::-webkit-details-marker]:hidden", !commissionSlot && "hidden")}>
              <span>Read the agreement and the {agreement.clauses.length} key points</span>
              <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className={cn("space-y-4", commissionSlot && "mt-4")}>
            <FullAgreement agreement={agreement} own={own} stale={staleWording} editable={editable} accepted={Boolean(acceptedVersion)} onSaved={onAccepted} onEditing={trackEditing("agreement")} />
            {current || locked ? (
              <ul className="grid gap-2.5">
                {agreement.clauses.map((c) => (
                  <li key={c.id} className="flex items-start gap-3 rounded-xl bg-white/70 p-4 text-[16px]">
                    <CheckCircle2 className={cn("mt-0.5 size-5 shrink-0", current ? "text-pine" : "text-muted-foreground")} aria-hidden />
                    {c.label}
                  </li>
                ))}
              </ul>
            ) : (
              <fieldset>
                <legend className="sr-only">Key points</legend>
                <ul className="grid gap-2.5">
                  {agreement.clauses.map((c) => {
                    const on = ticked.includes(c.id);
                    return (
                      <li key={c.id}>
                        <label className={cn("flex cursor-pointer items-start gap-3.5 rounded-xl border p-4 text-[16px] transition-colors", on ? "border-pine/40 bg-mint/50" : "border-line bg-white/80 hover:border-sage")}>
                          <Checkbox className="mt-0.5 size-5 rounded" checked={on} onCheckedChange={(v) => setTicked((t) => (v ? [...t, c.id] : t.filter((x) => x !== c.id)))} />
                          <span>{c.label}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            )}
            </div>
          </details>
        </Part>

        <Part n={commissionSlot ? 2 : 3} title="Accept" tone={current ? "done" : "neutral"} pill={current ? "Accepted" : undefined}>
          {current ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl bg-mint p-4 text-[16px] text-mint-ink">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
                <span>
                  <span className="font-semibold">Accepted by {fullName || "you"}{acceptedAt ? ` on ${dayMonthLong(acceptedAt)}` : ""}.</span>
                  {editable ? <span className="block text-[15px]">If you change your terms or the wording above, you&apos;ll accept again.</span> : null}
                </span>
              </div>
              {acceptedNote ? (
                <p className="rounded-xl bg-muted/60 p-4 text-[15px]">
                  <span className="block text-muted-foreground">Your note for FUYL</span>
                  <span className="whitespace-pre-line">{acceptedNote}</span>
                </p>
              ) : null}
              {onContinue ? (
                <Button type="button" size="xl" onClick={onContinue} className="h-14 rounded-xl px-7 text-[17px]">
                  Continue to payout details
                </Button>
              ) : null}
            </div>
          ) : locked ? (
            <p className="text-muted-foreground">Not accepted.</p>
          ) : (
            <div className="space-y-5">
              {acceptedVersion && acceptedVersion !== agreement.version ? (
                <p className="rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">FUYL updated the partner agreement. Please read it and accept it again.</p>
              ) : acceptedVersion && !termsAccepted ? (
                <p className="rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">Your terms changed. Please check them and accept again. Payouts wait until you do.</p>
              ) : null}
              {signup && asked && !commissionSlot ? (
                <div className="space-y-2">
                  <Label htmlFor="agreement-note" className="text-[16px] font-semibold">
                    Anything FUYL should know about your request? <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Textarea id="agreement-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} className="bg-white/80 text-[15px]" placeholder="For example, why these terms suit how you work." />
                </div>
              ) : null}
              <div className="rounded-xl bg-muted/60 p-4 sm:p-5">
                {!fullName ? (
                  <p className="text-[15px] text-rose-ink">Add your full name in step 1 first. It goes on the agreement.</p>
                ) : editing ? (
                  <p className="text-[15px] text-ember-ink">Send or cancel your changes above before you accept.</p>
                ) : !sent ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                    <Button type="button" size="xl" disabled={!all || pending} onClick={send} className="h-14 rounded-xl px-7 text-[17px]">
                      I accept
                    </Button>
                    <p className="text-[15px] text-muted-foreground">
                      {all ? `We'll send a 6-digit code to ${phoneMasked} on WhatsApp to confirm it's you.` : `All ${agreement.clauses.length} points in part ${commissionSlot ? 1 : 2} need to be ticked first.`}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-[15px]">Enter the 6-digit code we sent to {phoneMasked} on WhatsApp.</p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Label htmlFor="agreement-otp" className="sr-only">
                        Code
                      </Label>
                      <Input
                        ref={codeInput}
                        id="agreement-otp"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && code.length === 6 && all && !pending) accept();
                        }}
                        className="h-14 w-44 rounded-xl bg-white/90 px-4 text-[18px] tracking-[0.3em]"
                      />
                      <Button type="button" size="xl" disabled={pending || code.length !== 6 || !all} onClick={accept} className="h-14 rounded-xl px-7">
                        {pending ? "Confirming…" : "Confirm"}
                      </Button>
                      <Button type="button" variant="ghost" size="xl" disabled={pending} onClick={send} className="h-14 rounded-xl">
                        Resend code
                      </Button>
                    </div>
                  </div>
                )}
                <p className="mt-3 text-[13px] text-muted-foreground">We record your name, the time, your IP address and device with your acceptance.</p>
              </div>
            </div>
          )}
        </Part>
      </div>
    </StepCard>
  );
}
