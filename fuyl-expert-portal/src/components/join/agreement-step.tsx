"use client";

import { CheckCircle2, Pencil, Printer, RotateCcw } from "lucide-react";
import { useState } from "react";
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
import { StepCard } from "./steps";

type Tone = "neutral" | "proposed" | "done";

const PILL: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  proposed: "bg-dusk text-dusk-ink",
  done: "bg-mint text-mint-ink",
};

/** One numbered part of the step: the commission, the agreement, accepting. */
function Part({ n, title, pill, tone = "neutral", intro, children }: { n: number; title: string; pill?: string; tone?: Tone; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-white/55 p-5 sm:p-6" aria-labelledby={`part-${n}`}>
      <div className="flex flex-wrap items-start gap-3">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-[15px] font-semibold", tone === "done" ? "bg-mint text-mint-ink" : "bg-forest text-white")}>
          {tone === "done" ? <CheckCircle2 className="size-5" aria-hidden /> : n}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 id={`part-${n}`} className="text-[18px] font-semibold">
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

/* ------------------------------ Commission -------------------------------- */

function CommissionPart({
  plan,
  standard,
  tds,
  editable,
  accepted,
  onSaved,
  onEditing,
}: {
  plan: CommissionPlan | null;
  standard: CommissionPlan | null;
  tds: { percent: number; threshold: number };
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
  const [pending, start] = useSafeTransition();
  const p = plan ?? standard ?? { ...BLANK, id: "", version: 1 };
  const proposal = Boolean(plan?.customFor);
  const changes = proposal && standard ? planChanges(standard, p) : [];
  const blocks = planProducts(p);
  const none = !plan && !standard;

  const reset = () =>
    start(async () => {
      if (accepted && !window.confirm("Use FUYL's standard commission? You'll need to accept again.")) return;
      const r = await resetMyCommercials();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Done");
      onSaved?.();
    });

  return (
    <Part
      n={1}
      title={proposal ? "Your proposed commission" : "FUYL's standard commission"}
      pill={!editable ? undefined : proposal ? "Proposed by you · FUYL reviews it" : "Standard rates"}
      tone={proposal ? "proposed" : "neutral"}
      intro={
        !editable
          ? "What FUYL pays you on each sale."
          : proposal
            ? "FUYL reviews these with your application, and approves them or asks you to change them."
            : "What FUYL pays you on each sale. Happy with it? Carry on. Want different terms? Change any value to propose your own."
      }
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
          {accepted ? <p className="rounded-xl bg-ember-wash p-3 text-[15px] text-ember-ink">You&apos;ve accepted already. Saving a change means you accept again.</p> : null}
          <div className="grid gap-4 lg:grid-cols-2">
            {PRODUCTS.map((x) => (
              <ProductBlock key={x.id} id={x.id} name={x.name} initial={blocks.find((b) => b.product === x.id)} />
            ))}
          </div>
          <SharedTermsFields plan={p} />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="xl" disabled={pending} className="rounded-xl">
              {pending ? "Saving…" : "Save my proposal"}
            </Button>
            <Button type="button" variant="outline" size="xl" disabled={pending} onClick={() => setEditing(false)} className="rounded-xl">
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          {none ? (
            <p className="mb-4 rounded-xl bg-muted/70 p-4 text-[15px]">FUYL hasn&apos;t set its standard commission yet. Propose yours and FUYL reviews it.</p>
          ) : (
            <>
              {changes.length ? (
                <div className="mb-4 rounded-xl bg-dusk/60 p-4 text-[15px] text-dusk-ink">
                  <p className="font-semibold">What you changed from the standard</p>
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {changes.map((c) => (
                      <li key={c} className="flex gap-2">
                        <span aria-hidden>•</span>
                        {c}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <CommissionTable plan={p} tds={tds} />
            </>
          )}
          {editable ? (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" size="lg" onClick={() => setEditing(true)} className="h-12 rounded-xl border border-forest/25 px-5">
                <Pencil className="size-4" aria-hidden />
                {proposal ? "Change my proposal" : "Propose different values"}
              </Button>
              {proposal && standard ? (
                <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={reset} className="h-12 rounded-xl px-4">
                  <RotateCcw className="size-4" aria-hidden />
                  Use the standard rates
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </Part>
  );
}

/* ------------------------------- Agreement -------------------------------- */

function AgreementBody({ text }: { text: string }) {
  return (
    <div tabIndex={0} className="max-h-[26rem] overflow-y-auto rounded-xl border border-line bg-white/80 p-5 text-[15px] leading-relaxed whitespace-pre-line sm:p-6" aria-label="Agreement text">
      {text}
    </div>
  );
}

function AgreementPart({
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
  const [text, setText] = useState(own ?? agreement.body);
  const [pending, start] = useSafeTransition();
  const shown = own ?? agreement.body;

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
    <Part
      n={2}
      title={agreement.title}
      pill={!editable ? undefined : own ? "Your wording · FUYL reviews it" : "FUYL's wording"}
      tone={own ? "proposed" : "neutral"}
      intro={editable ? "Read it through. You can edit the wording to propose changes; the key points you tick below stay as they are." : "Read it through before you accept."}
    >
      {editing && editable ? (
        <div className="space-y-3">
          {accepted ? <p className="rounded-xl bg-ember-wash p-3 text-[15px] text-ember-ink">You&apos;ve accepted already. Saving a change means you accept again.</p> : null}
          <Textarea aria-label="Agreement text" value={text} onChange={(e) => setText(e.target.value)} rows={20} maxLength={30000} className="bg-white/90 text-[15px] leading-relaxed" />
          <div className="flex flex-wrap gap-3">
            <Button type="button" size="xl" disabled={pending} onClick={save} className="rounded-xl">
              {pending ? "Saving…" : "Save my wording"}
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
              FUYL updated the agreement since you edited the wording, so your earlier changes no longer apply. Below is the new text; edit it again if you still want changes.
            </p>
          ) : null}
          <AgreementBody text={shown} />
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {editable ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => {
                    setText(shown);
                    setEditing(true);
                  }}
                  className="h-12 rounded-xl border border-forest/25 px-5"
                >
                  <Pencil className="size-4" aria-hidden />
                  {own ? "Change my wording" : "Edit the wording"}
                </Button>
                {own ? (
                  <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={reset} className="h-12 rounded-xl px-4">
                    <RotateCcw className="size-4" aria-hidden />
                    Use FUYL&apos;s wording
                  </Button>
                ) : null}
              </>
            ) : null}
            <a href={`/agreement/${encodeURIComponent(agreement.version)}`} target="_blank" rel="noopener" className="inline-flex h-12 items-center gap-2 rounded-xl px-4 text-[15px] font-medium text-pine hover:bg-muted/60">
              <Printer className="size-4" aria-hidden /> Print or save as PDF
            </a>
          </div>
        </>
      )}
    </Part>
  );
}

/* --------------------------------- Step ----------------------------------- */

export function AgreementStep({
  agreement,
  plan,
  standard = null,
  signup = false,
  agreementText,
  acceptedVersion,
  acceptedAt,
  acceptedNote,
  fullName,
  phoneMasked,
  locked,
  onAccepted,
  termsAccepted = true,
}: {
  agreement: AgreementView;
  plan: CommissionPlan | null;
  /** FUYL's standard plan, to show what the expert changed. */
  standard?: CommissionPlan | null;
  /** During signup: the expert can propose their own commission and agreement wording. */
  signup?: boolean;
  /** The expert's own wording of the agreement text, if they edited it. */
  agreementText?: { body: string; basedOn: string };
  /** False when an older plan has terms the expert hasn't accepted yet. */
  termsAccepted?: boolean;
  acceptedVersion?: string;
  acceptedAt?: string;
  /** What the expert wrote for FUYL when they accepted. */
  acceptedNote?: string;
  fullName: string;
  phoneMasked: string;
  locked: boolean;
  onAccepted?: () => void;
}) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [editingParts, setEditingParts] = useState<string[]>([]);
  const [pending, start] = useSafeTransition();
  const editable = signup && !locked;
  const editing = editingParts.length > 0;
  const trackEditing = (part: string) => (on: boolean) => setEditingParts((x) => (on ? [...new Set([...x, part])] : x.filter((y) => y !== part)));
  const own = signup && agreementText?.basedOn === agreement.version ? agreementText.body : undefined;
  const staleWording = Boolean(signup && agreementText && agreementText.basedOn !== agreement.version);
  const current = acceptedVersion === agreement.version && termsAccepted;
  const count = agreement.clauses.filter((c) => ticked.includes(c.id)).length;
  const all = count === agreement.clauses.length;

  const send = () =>
    start(async () => {
      const r = await sendAgreementOtp();
      if (!r.ok) return void toast.error(r.error);
      setSent(true);
      toast.success(r.devCode ? `Code sent. Dev code: ${r.devCode}` : (r.message ?? "Code sent"));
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
      setTicked([]);
      setSent(false);
      setNote("");
      onAccepted?.();
    });

  return (
    <StepCard
      title="Agreement and commercials"
      intro={signup ? "Three parts: check your commission, read the partner agreement, then accept. Your progress is saved as you go." : "Read your commission and the partner agreement, then accept."}
    >
      <div className="space-y-5">
        <CommissionPart plan={plan} standard={standard} tds={agreement.tds} editable={editable} accepted={Boolean(acceptedVersion)} onSaved={onAccepted} onEditing={trackEditing("commission")} />
        <AgreementPart agreement={agreement} own={own} stale={staleWording} editable={editable} accepted={Boolean(acceptedVersion)} onSaved={onAccepted} onEditing={trackEditing("agreement")} />

        <Part
          n={3}
          title="Accept"
          tone={current ? "done" : "neutral"}
          pill={current ? "Accepted" : `${count} of ${agreement.clauses.length} ticked`}
          intro={current ? undefined : "Tick each key point, then confirm with a code sent to your phone. We record your name, the time, IP address and device."}
        >
          {current ? (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-[16px]">
                <CheckCircle2 className="size-5 shrink-0 text-pine" aria-hidden />
                Accepted by {fullName || "you"}
                {acceptedAt ? ` on ${dayMonthLong(acceptedAt)}` : ""}.
              </p>
              {acceptedNote ? (
                <p className="rounded-xl bg-muted/60 p-4 text-[15px]">
                  <span className="block text-muted-foreground">Your note for FUYL</span>
                  <span className="whitespace-pre-line">{acceptedNote}</span>
                </p>
              ) : null}
              {editable ? <p className="text-sm text-muted-foreground">Changing your commission or the wording above means you accept again.</p> : null}
            </div>
          ) : locked ? (
            <p className="text-muted-foreground">Not accepted.</p>
          ) : (
            <div className="space-y-5">
              {acceptedVersion && acceptedVersion !== agreement.version ? (
                <p className="rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">FUYL updated the partner agreement. Please read it and accept it again.</p>
              ) : acceptedVersion && !termsAccepted ? (
                <p className="rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">Your commission terms changed. Please read them and accept again. Payouts wait until you do.</p>
              ) : null}
              <fieldset>
                <legend className="sr-only">Key points</legend>
                <ul className="grid gap-2.5">
                  {agreement.clauses.map((c) => {
                    const on = ticked.includes(c.id);
                    return (
                      <li key={c.id}>
                        <label
                          className={cn(
                            "flex cursor-pointer items-start gap-3.5 rounded-xl border p-4 text-[16px] transition-colors",
                            on ? "border-pine/40 bg-mint/50" : "border-line bg-white/80 hover:border-sage",
                          )}
                        >
                          <Checkbox className="mt-0.5 size-5 rounded" checked={on} onCheckedChange={(v) => setTicked((t) => (v ? [...t, c.id] : t.filter((x) => x !== c.id)))} />
                          <span>{c.label}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
              {signup ? (
                <div className="space-y-2">
                  <Label htmlFor="agreement-note" className="text-[16px] font-semibold">
                    Anything else for FUYL? <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Textarea id="agreement-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} className="bg-white/80 text-[15px]" />
                </div>
              ) : null}
              <div className="rounded-xl bg-muted/60 p-4 sm:p-5">
                {!fullName ? (
                  <p className="text-[15px] text-rose-ink">Add your full name in step 1 first. It goes on the agreement.</p>
                ) : editing ? (
                  <p className="text-[15px] text-ember-ink">Save or cancel your changes above before you accept.</p>
                ) : !sent ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="button" size="xl" disabled={!all || pending} onClick={send} className="h-14 rounded-xl px-6">
                      Send code to {phoneMasked}
                    </Button>
                    <p className="text-[15px] text-muted-foreground">{all ? "We send a 6-digit code on WhatsApp." : "Tick every key point to continue."}</p>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="agreement-otp" className="text-[15px] font-semibold">
                        Code sent to {phoneMasked}
                      </Label>
                      <Input
                        id="agreement-otp"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                        className="h-14 w-44 rounded-xl bg-white/90 px-4 text-[18px] tracking-[0.3em]"
                      />
                    </div>
                    <Button type="button" size="xl" disabled={pending || code.length !== 6 || !all} onClick={accept} className="h-14 rounded-xl px-7">
                      I accept
                    </Button>
                    <Button type="button" variant="ghost" size="xl" disabled={pending} onClick={send} className="h-14 rounded-xl">
                      Resend code
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </Part>
      </div>
    </StepCard>
  );
}
