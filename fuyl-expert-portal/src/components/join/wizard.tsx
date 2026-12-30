"use client";

import Link from "next/link";
import { CheckCircle2, Circle, Clock, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { toast } from "sonner";
import { useSafeTransition } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import type { Profession } from "@/lib/domain/types";
import { maskPhone } from "@/lib/phone";
import { missing, planChangedSinceAccepted, planTermsPending } from "@/lib/signup";
import { ResendVerification } from "@/components/portal/resend-verify";
import { cn } from "@/lib/utils";
import type { getSignup } from "@/server/queries";
import { submitForReview } from "@/server/signup-actions";
import { JoinGuide, ProfileForm } from "./profile-step";
import { AgreementStep } from "./agreement-step";
import { OfferView, PracticeForm, SuggestForm } from "./offer-step";
import { DocumentsStep, PayoutStep, StepCard } from "./steps";

export type SignupData = Awaited<ReturnType<typeof getSignup>>;

const LEGACY_STEPS = ["Profile and documents", "Agreement and commercials", "Payout details", "FUYL review"];
/** Since the offer flow: practice and payout details share a step; the offer opens once the practice is answered. */
const OFFER_STEPS = ["Profile and documents", "Your practice and payout details", "Your offer and agreement", "FUYL review"];

export function JoinWizard({ data }: { data: SignupData }) {
  const { expert, documents, payout, agreement, plan, acceptance } = data;
  const router = useRouter();
  const locked = expert.status === "under_review" || expert.status === "suspended";
  const m = missing({ expert, plan, documents, payoutMethod: payout?.method, agreementVersion: agreement.version });
  const offerFlow = Boolean(expert.offerFlow);
  const STEPS = offerFlow ? OFFER_STEPS : LEGACY_STEPS;
  // Where each part lives in this expert's step order.
  const PAYOUT = offerFlow ? 1 : 2;
  const PRACTICE = offerFlow ? 1 : -1;
  const AGREE = offerFlow ? 2 : 1;
  const REVIEW = STEPS.length - 1;
  const practiceTodo = offerFlow && !expert.practice ? ["answer the questions"] : [];
  const agreementTodo = m.agreement.filter((x) => x !== "answer About your practice");
  const stepDone = offerFlow
    ? [!m.profile.length && !m.documents.length, !practiceTodo.length, !m.agreement.length, expert.status === "under_review"]
    : [!m.profile.length && !m.documents.length, !m.agreement.length, !m.payout.length, expert.status === "under_review"];
  // What must be finished before the next tab opens (payout details are optional).
  const required = offerFlow
    ? [!m.profile.length && !m.documents.length, !practiceTodo.length, !m.agreement.length, true]
    : [!m.profile.length && !m.documents.length, !m.agreement.length, true, true];
  const todoFor = (i: number) =>
    i === 0 ? [...m.profile, ...m.documents] : i === PRACTICE ? ["answer About your practice"] : i === AGREE ? agreementTodo : [];
  // Sent back or under review: every tab stays open to look through or edit.
  const open = (i: number) => locked || expert.status === "changes_requested" || required.slice(0, i).every(Boolean);
  const [offerMode, setOfferMode] = useState<"offer" | "suggest">("offer");
  const firstOpen = locked ? REVIEW : stepDone.findIndex((d) => !d);
  const [step, setStep] = useState(firstOpen === -1 ? REVIEW : firstOpen);
  const [profession, setProfession] = useState<Profession>(expert.profession);
  const [pending, start] = useSafeTransition();

  // `force` right after a save: the page's data catches up a moment later.
  const go = (i: number, force = false) => {
    if (!force && !open(i)) {
      const first = required.findIndex((d) => !d);
      toast.error(`Finish "${STEPS[first]}" first: ${todoFor(first).join(", ") || "it isn't complete yet"}.`);
      return;
    }
    setStep(i);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Coming back from the email link in another tab: pick up the confirmed email without a reload.
  useEffect(() => {
    const onFocus = () => router.refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [router]);

  const submit = () =>
    start(async () => {
      const r = await submitForReview();
      if (!r.ok) return void toast.error(r.error);
      toast.success("Sent to FUYL for review");
      router.push("/join/welcome");
    });

  return (
    <>
      {expert.status === "changes_requested" ? (
        <div className="mt-6 rounded-2xl border border-ember bg-ember-wash p-5 text-[16px] text-ember-ink">
          <p className="font-semibold">Your application is on hold: FUYL asked for changes</p>
          <p className="mt-1 whitespace-pre-line">{expert.reviewNote || "Please review your details and send them again."}</p>
          <p className="mt-2 text-[15px]">Every step is open to edit again. Make the changes, then send it to FUYL again from the last step.</p>
        </div>
      ) : null}
      {expert.status === "under_review" ? (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-line bg-mint p-5 text-[16px] text-mint-ink">
          <Clock className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>
            <span className="font-semibold">Your profile is with FUYL for review.</span> We verify documents within 2 working days and message you on WhatsApp. You can look through your details below; they&apos;re locked until review is done.{" "}
            <Link href="/join/welcome" className="font-semibold underline underline-offset-4">
              Back to your welcome page
            </Link>
          </p>
        </div>
      ) : null}

      <ol className="mt-8 mb-3 grid grid-cols-4 gap-2 sm:mb-8 sm:gap-3">
        {STEPS.map((s, i) => {
          const on = i === step;
          const done = stepDone[i];
          const shut = !open(i);
          return (
            <li key={s}>
              <button
                type="button"
                onClick={() => go(i)}
                aria-current={on ? "step" : undefined}
                aria-disabled={shut || undefined}
                title={shut ? "Finish the earlier steps first" : undefined}
                className={cn(
                  "flex h-full min-h-14 w-full items-center justify-center gap-3 rounded-2xl border px-2 py-2.5 text-left text-[16px] sm:min-h-16 sm:justify-start sm:px-4 sm:py-3",
                  on ? "border-forest bg-forest font-semibold text-white" : "border-line bg-white/70 text-muted-foreground hover:border-sage",
                  done && !on && "text-foreground",
                  shut && "cursor-not-allowed opacity-60 hover:border-line",
                )}
              >
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold", on ? "bg-ember text-forest" : done ? "bg-mint text-mint-ink" : "bg-sand")}>
                  {shut ? <Lock className="size-3.5" aria-label="Locked" /> : done && !on ? "✓" : i + 1}
                </span>
                <span className="hidden sm:inline">{s}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mb-6 text-[15px] text-muted-foreground sm:hidden">
        Step {step + 1} of {STEPS.length}: <span className="font-semibold text-foreground">{STEPS[step]}</span>
      </p>

      {step < REVIEW && expert.email && !expert.emailVerifiedAt ? (
        <p className="glass mb-6 rounded-2xl px-5 py-4 text-[15px]">
          <span className="font-semibold">Confirm {expert.email}</span>: we sent a link to it. You can keep going; the application is sent once it&apos;s confirmed.{" "}
          <ResendVerification devLink={data.verifyLink} />
        </p>
      ) : null}

      {step === 0 ? (
        <ProfileForm
          initial={expert}
          mode="join"
          locked={locked}
          onProfessionChange={setProfession}
          onSaved={(next) => {
            router.refresh();
            if (!next) return;
            // Documents sit beside the profile: go there first if any are still needed.
            if (m.documents.length) document.getElementById("documents")?.scrollIntoView({ behavior: "smooth", block: "start" });
            else go(1, true);
          }}
          beside={{
            top: <JoinGuide current={profession} part="keep" />,
            side: (
              <div id="documents" className="scroll-mt-28">
                <DocumentsStep profession={profession} documents={documents} locked={locked} compact />
              </div>
            ),
          }}
        />
      ) : null}

      {step === PRACTICE ? (
        <div className="space-y-6">
          <PracticeForm
            questions={data.practiceQuestions}
            practice={expert.practice}
            onDone={() => {
              // Payout details come next on the same step; once they're in, straight on to the offer.
              if (!payout) {
                router.refresh();
                document.getElementById("payout-details")?.scrollIntoView({ behavior: "smooth", block: "start" });
                return;
              }
              // One transition, so the offer appears together with its fresh figures.
              startTransition(() => {
                setOfferMode("offer");
                setStep(AGREE);
                router.refresh();
              });
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onCancel={expert.practice ? () => go(AGREE) : undefined}
          />
          <div id="payout-details" className="scroll-mt-28">
            <PayoutStep
              payout={payout}
              tds={agreement.tds}
              locked={locked}
              onSkip={expert.practice && !payout ? () => go(AGREE) : undefined}
              onSaved={() => {
                router.refresh();
                if (expert.practice) go(AGREE, true);
              }}
            />
          </div>
        </div>
      ) : null}

      {step === AGREE && offerFlow && !expert.practice ? (
        <StepCard title="Your offer and agreement" intro="Fill in your practice details first.">
          <Button size="xl" className="h-14 rounded-full px-7 text-[17px]" onClick={() => go(PRACTICE)}>
            Go to your practice details
          </Button>
        </StepCard>
      ) : null}

      {step === AGREE && offerFlow && expert.practice && offerMode === "suggest" && plan ? (
        <SuggestForm
          plan={plan}
          standardDiscount={data.standard?.customerDiscountPercent ?? 10}
          consultationsOptIn={expert.consultationsOptIn}
          offerNote={expert.offerNote}
          onCancel={() => setOfferMode("offer")}
          onDone={() => {
            startTransition(() => {
              setOfferMode("offer");
              router.refresh();
            });
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      ) : null}

      {step === AGREE && (!offerFlow || (expert.practice && offerMode === "offer")) ? (
        <AgreementStep
          commissionSlot={
            offerFlow && plan ? (
              <OfferView
                plan={plan}
                price={data.prices.complete}
                tds={agreement.tds}
                consultationsOptIn={expert.consultationsOptIn}
                offerNote={expert.offerNote}
                editable={!locked}
                onSuggest={() => {
                  setOfferMode("suggest");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                onAccept={() => document.getElementById("agreement-rules")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                howItWorksHref="/join/how-it-works?from=join"
              />
            ) : undefined
          }
          agreement={agreement}
          plan={plan}
          standard={data.standard}
          prices={data.prices}
          signup
          agreementText={expert.agreementText}
          acceptedVersion={expert.agreementVersion}
          termsAccepted={!planTermsPending(expert, plan) && !planChangedSinceAccepted(expert, plan)}
          acceptedAt={acceptance?.acceptedAt}
          acceptedNote={acceptance?.note}
          fullName={expert.fullName}
          phoneMasked={maskPhone(expert.phone)}
          locked={locked}
          onAccepted={() => router.refresh()}
          onContinue={() => go(offerFlow ? REVIEW : PAYOUT, true)}
        />
      ) : null}

      {step === PAYOUT && !offerFlow ? (
        <PayoutStep
          payout={payout}
          tds={agreement.tds}
          locked={locked}
          onSaved={() => {
            router.refresh();
            go(PAYOUT + 1);
          }}
        />
      ) : null}

      {step === REVIEW ? (
        <StepCard
          title="FUYL review"
          intro="FUYL verifies your documents and confirms your commission plan. Once approved, your discount code and referral link are created and we send a welcome on WhatsApp and email."
        >
          <ul className="space-y-3">
            {(
              [
                ["Profile", m.profile, 0],
                ["Documents", m.documents, 0],
                ...(offerFlow ? ([["Your practice", practiceTodo, PRACTICE]] as const) : []),
                ["Payout details", m.payout, PAYOUT],
                [offerFlow ? "Offer and agreement" : "Agreement", offerFlow ? agreementTodo : m.agreement, AGREE],
              ] as const
            )
              .slice()
              .sort((a, b) => a[2] - b[2])
              .map(([label, todo, i]) => (
              <li key={label} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/70 p-4 text-[16px] ring-1 ring-line">
                {todo.length ? <Circle className="size-5 text-muted-foreground" aria-hidden /> : <CheckCircle2 className="size-5 text-pine" aria-hidden />}
                <span className="font-semibold">{label}</span>
                <span className="text-muted-foreground">{todo.length ? (label === "Payout details" ? "Not added yet. You can add them later." : `Still needed: ${todo.join(", ")}`) : "Done"}</span>
                {todo.length && !locked ? (
                  <button type="button" onClick={() => go(i)} className="ml-auto font-medium text-pine hover:underline">
                    Go to step {i + 1}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {expert.email && !expert.emailVerifiedAt ? (
            <p className="mt-4">
              <ResendVerification devLink={data.verifyLink} />
            </p>
          ) : null}
          {locked ? null : (
            <Button size="xl" className="mt-6 h-14 rounded-xl px-7 text-[17px]" disabled={!m.complete || pending} onClick={submit}>
              {pending ? "Sending…" : expert.status === "changes_requested" ? "Send to FUYL again" : "Send to FUYL for review"}
            </Button>
          )}
        </StepCard>
      ) : null}

      {step < REVIEW ? (
        <div className="mt-6 flex justify-between gap-3">
          {step > 0 ? (
            <Button variant="outline" size="xl" onClick={() => go(step - 1)} className="rounded-xl">
              Back
            </Button>
          ) : (
            <span />
          )}
          {open(step + 1) ? (
            <Button size="xl" onClick={() => go(step + 1)} className="rounded-xl">
              Next
            </Button>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-3 text-right">
              <p className="max-w-xs text-[14px] text-muted-foreground">
                Still needed: {todoFor(step).slice(0, 3).join(", ")}
                {todoFor(step).length > 3 ? ` and ${todoFor(step).length - 3} more` : ""}
              </p>
              <Button size="xl" disabled className="rounded-xl">
                <Lock className="size-4" aria-hidden /> Next
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}
