"use client";

import { Commercials } from "@/components/commercials";
import { BLANK, ProductBlock, SharedTermsFields } from "@/components/commercials-fields";
import { CheckCircle2, Download, FileText, Loader2, MessageSquare, Printer, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useSafeTransition } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { planProducts } from "@/lib/commission";
import { planChanges } from "@/lib/plan-text";
import { PRODUCTS } from "@/lib/products";
import type { CommissionPlan, DocumentType, ExpertDocument, Profession } from "@/lib/domain/types";
import { dayMonthLong, inr } from "@/lib/format";
import { DOC_HINT, DOC_LABEL, UPLOADABLE_DOCS, requiredDocs } from "@/lib/signup";
import { DOC_LIMIT_MB } from "@/lib/limits";
import { cn } from "@/lib/utils";
import type { AgreementView, PayoutSummary } from "@/server/queries";
import { acceptAgreement, deleteDocument, resetMyAgreementText, resetMyCommercials, saveMyAgreementText, saveMyCommercials, savePayout, sendAgreementOtp, uploadDocument } from "@/server/signup-actions";

const inputCls = "h-14 rounded-xl bg-white/70 px-4 text-[17px]";

export function StepCard({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="glass rounded-[20px] p-6 sm:p-7">
      <h2 className="text-[21px] font-semibold">{title}</h2>
      {intro ? <p className="mt-2 max-w-3xl text-[16px] text-muted-foreground">{intro}</p> : null}
      <div className="mt-6">{children}</div>
    </section>
  );
}

/* ------------------------------ Documents -------------------------------- */

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function DocumentsStep({
  profession,
  documents,
  locked,
}: {
  profession: Profession;
  documents: ExpertDocument[];
  locked: boolean;
}) {
  const required = requiredDocs(profession);
  // Older applications may still hold a cancelled cheque; show it so it can be removed.
  const legacy: DocumentType[] = documents.some((d) => d.type === "cheque") ? ["cheque"] : [];
  const types: DocumentType[] = [...required, ...UPLOADABLE_DOCS.filter((t) => !required.includes(t)), ...legacy];
  return (
    <StepCard
      title="Documents"
      intro={`Upload clear scans or photos (PDF, JPG, PNG or WebP, up to ${DOC_LIMIT_MB} MB each). Files are stored privately and seen only by FUYL's review team.`}
    >
      <ul className="divide-y divide-line glass rounded-[20px]">
        {types.map((t) => (
          <DocRow key={t} type={t} required={required.includes(t)} files={documents.filter((d) => d.type === t)} locked={locked} />
        ))}
      </ul>
    </StepCard>
  );
}

function DocRow({ type, required, files, locked }: { type: DocumentType; required: boolean; files: ExpertDocument[]; locked: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useSafeTransition();
  const has = files.length > 0;

  const upload = (file: File) => {
    if (file.size > DOC_LIMIT_MB * 1024 * 1024) {
      toast.error(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. Documents can be up to ${DOC_LIMIT_MB} MB; try a smaller scan or photo.`);
      if (input.current) input.current.value = "";
      return;
    }
    const fd = new FormData();
    fd.set("type", type);
    fd.set("file", file);
    start(async () => {
      const r = await uploadDocument(fd);
      if (r.ok) toast.success(`${DOC_LABEL[type]} uploaded`);
      else toast.error(r.error);
      if (input.current) input.current.value = "";
    });
  };
  const remove = (id: string) =>
    start(async () => {
      const r = await deleteDocument(id);
      if (r.ok) toast.success("Removed");
      else toast.error(r.error);
    });

  return (
    <li className="flex flex-wrap items-start gap-4 p-5">
      <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-full", has ? "bg-mint text-mint-ink" : "bg-sand text-muted-foreground")}>
        {has ? <CheckCircle2 className="size-5" aria-hidden /> : <FileText className="size-5" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-semibold">
          {DOC_LABEL[type]}{" "}
          {type === "cheque" ? (
            <span className="text-sm font-normal text-muted-foreground">No longer needed</span>
          ) : required ? (
            <span className="text-sm font-medium text-ember-ink">Required</span>
          ) : (
            <span className="text-sm font-normal text-muted-foreground">Optional</span>
          )}
        </p>
        {DOC_HINT[type] ? <p className="mt-1 text-[15px] text-muted-foreground">{DOC_HINT[type]}</p> : null}
        {files.map((f) => (
          <div key={f.id} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
            <a href={`/api/documents/${f.id}`} target="_blank" rel="noopener" className="inline-flex min-w-0 items-center gap-1.5 font-medium text-pine underline-offset-4 hover:underline">
              <Download className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{f.filename}</span>
            </a>
            <span className="text-muted-foreground">{kb(f.size)}</span>
            {locked ? null : (
              <button type="button" onClick={() => remove(f.id)} disabled={pending} className="inline-flex items-center gap-1 text-muted-foreground hover:text-rose-ink" aria-label={`Remove ${f.filename}`}>
                <Trash2 className="size-4" aria-hidden /> Remove
              </button>
            )}
          </div>
        ))}
      </div>
      {locked ? null : (
        <>
          <input
            ref={input}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label={`Upload ${DOC_LABEL[type]}`}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
            }}
          />
          <Button type="button" variant="outline" size="lg" disabled={pending} onClick={() => input.current?.click()} className="rounded-xl">
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
            {has ? "Add another" : "Upload"}
          </Button>
        </>
      )}
    </li>
  );
}

/* --------------------------- Agreement and plan --------------------------- */

/** "2% TDS once your commission this financial year passes ₹20,000" */
export const tdsText = (tds: { percent: number; threshold: number }) =>
  tds.percent ? `${tds.percent}% TDS once your commission this financial year (April to March) passes ${inr(tds.threshold)}` : "no TDS";

/** The plan's own terms, in a scrolling box. */
export function PlanTerms({ plan }: { plan: Pick<CommissionPlan, "name" | "terms" | "termsVersion"> }) {
  if (!plan.terms?.trim()) return null;
  return (
    <div className="mt-5">
      <h3 className="mb-3 text-[17px] font-semibold">
        {plan.name} terms
      </h3>
      <div tabIndex={0} className="max-h-64 overflow-y-auto rounded-xl border border-line bg-white/70 p-5 text-[15px] leading-relaxed whitespace-pre-line" aria-label="Plan terms">
        {plan.terms}
      </div>
    </div>
  );
}

export function PlanCard({ plan, tds }: { plan: CommissionPlan | null; tds?: { percent: number; threshold: number } }) {
  if (!plan) return <p className="rounded-xl bg-muted/70 p-5 text-[16px]">FUYL assigns your commercial terms during review.</p>;
  return (
    <div>
      <p className="mb-3 text-[17px] font-semibold">{plan.name}</p>
      <Commercials plan={plan} tds={tds} />
      <p className="mt-2 text-sm text-muted-foreground">FUYL confirms your commercials at approval. Once you&apos;re approved they&apos;re locked.</p>
    </div>
  );
}

/**
 * The expert's commercials during signup: FUYL's standard terms for their
 * profession to start with, which they can change to propose their own.
 */
function CommercialsEditor({
  plan,
  standard,
  tds,
  locked,
  accepted,
  onSaved,
}: {
  plan: CommissionPlan | null;
  standard: CommissionPlan | null;
  tds: { percent: number; threshold: number };
  locked: boolean;
  accepted: boolean;
  onSaved?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useSafeTransition();
  const p = plan ?? standard ?? { ...BLANK, id: "", version: 1 };
  const proposal = Boolean(plan?.customFor);
  const changes = proposal && standard ? planChanges(standard, p) : [];
  const blocks = planProducts(p);

  const reset = () =>
    start(async () => {
      if (accepted && !window.confirm("Go back to the standard terms? You'll need to accept the agreement again.")) return;
      const r = await resetMyCommercials();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Done");
      onSaved?.();
    });

  if (editing && !locked)
    return (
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
        <p className="text-[15px] text-muted-foreground">
          Change any term you&apos;d like to propose. FUYL reviews your commercials with your application, and either approves them or asks you to change them.
          {accepted ? " Saving a change means you accept the agreement again with the new terms." : ""}
        </p>
        {p.note ? <p className="rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">{p.note}</p> : null}
        {PRODUCTS.map((x) => (
          <ProductBlock key={x.id} id={x.id} name={x.name} initial={blocks.find((b) => b.product === x.id)} />
        ))}
        <SharedTermsFields plan={p} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="xl" disabled={pending} className="rounded-xl">
            {pending ? "Saving…" : "Save commercials"}
          </Button>
          <Button type="button" variant="outline" size="xl" onClick={() => setEditing(false)} className="rounded-xl">
            Cancel
          </Button>
        </div>
      </form>
    );

  return (
    <div>
      {!plan && !standard ? (
        <p className="mb-4 rounded-xl bg-muted/70 p-5 text-[16px]">FUYL hasn&apos;t set its standard terms yet. Propose your commercials below and FUYL reviews them.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p className="text-[17px] font-semibold">{proposal ? "Your proposed commercials" : `${p.name}: FUYL's standard terms`}</p>
            {proposal ? <span className="rounded-full bg-dusk px-3 py-1 text-sm font-medium text-dusk-ink">FUYL reviews these</span> : null}
          </div>
          {changes.length ? (
            <div className="mb-4 rounded-xl border border-line bg-white/70 p-4 text-[15px]">
              <p className="font-semibold">You changed from the standard terms</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {changes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <Commercials plan={p} tds={tds} />
        </>
      )}
      {locked ? (
        <p className="mt-2 text-sm text-muted-foreground">FUYL confirms your commercials at approval. Once you&apos;re approved they&apos;re locked.</p>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="xl" onClick={() => setEditing(true)} className="rounded-xl border border-forest/25">
            {proposal ? "Change my proposal" : "Change commercials"}
          </Button>
          {proposal && standard ? (
            <Button type="button" variant="ghost" size="xl" disabled={pending} onClick={reset} className="rounded-xl">
              Go back to the standard terms
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function PrintLink({ version }: { version: string }) {
  return (
    <a href={`/agreement/${encodeURIComponent(version)}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-[15px] font-medium text-pine hover:underline">
      <Printer className="size-4" aria-hidden /> Print
    </a>
  );
}

function AgreementBody({ text }: { text: string }) {
  return (
    <div tabIndex={0} className="max-h-80 overflow-y-auto rounded-xl border border-line bg-white/70 p-5 text-[15px] leading-relaxed whitespace-pre-line" aria-label="Agreement text">
      {text}
    </div>
  );
}

/** The agreement text during signup: FUYL's wording to start with, which the expert can edit to propose their own. */
function AgreementTextEditor({
  agreement,
  own,
  locked,
  accepted,
  onSaved,
}: {
  agreement: AgreementView;
  own?: string;
  locked: boolean;
  accepted: boolean;
  onSaved?: () => void;
}) {
  const [editing, setEditing] = useState(false);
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
      if (accepted && !window.confirm("Go back to FUYL's wording? You'll need to accept the agreement again.")) return;
      const r = await resetMyAgreementText();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Done");
      setText(agreement.body);
      onSaved?.();
    });

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[17px] font-semibold">{agreement.title}</h3>
          {own ? <span className="rounded-full bg-dusk px-3 py-1 text-sm font-medium text-dusk-ink">Your wording · FUYL reviews it</span> : null}
        </div>
        <PrintLink version={agreement.version} />
      </div>
      {editing && !locked ? (
        <div className="space-y-3">
          <p className="text-[15px] text-muted-foreground">
            Edit the wording to propose your own. The key clauses below stay as they are. FUYL sees exactly what you changed and approves it or asks you to change it.
            {accepted ? " Saving a change means you accept the agreement again." : ""}
          </p>
          <Textarea aria-label="Agreement text" value={text} onChange={(e) => setText(e.target.value)} rows={18} maxLength={30000} className="bg-white/80 text-[15px] leading-relaxed" />
          <div className="flex flex-wrap gap-3">
            <Button type="button" size="xl" disabled={pending} onClick={save} className="rounded-xl">
              {pending ? "Saving…" : "Save agreement text"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xl"
              onClick={() => {
                setText(shown);
                setEditing(false);
              }}
              className="rounded-xl"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <AgreementBody text={shown} />
          {locked ? null : (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="xl"
                onClick={() => {
                  setText(shown);
                  setEditing(true);
                }}
                className="rounded-xl border border-forest/25"
              >
                {own ? "Change my wording" : "Edit the agreement text"}
              </Button>
              {own ? (
                <Button type="button" variant="ghost" size="xl" disabled={pending} onClick={reset} className="rounded-xl">
                  Go back to FUYL&apos;s wording
                </Button>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function AgreementStep({
  agreement,
  plan,
  standard = null,
  signup = false,
  agreementText,
  acceptedVersion,
  acceptedAt,
  acceptedComments,
  fullName,
  phoneMasked,
  locked,
  onAccepted,
  termsAccepted = true,
}: {
  agreement: AgreementView;
  plan: CommissionPlan | null;
  /** FUYL's standard plan, to show what they changed. */
  standard?: CommissionPlan | null;
  /** During signup: the expert can propose their own commercials and agreement wording, and comment on clauses. */
  signup?: boolean;
  /** The expert's own wording of the agreement text, if they edited it. */
  agreementText?: { body: string; basedOn: string };
  /** False when the plan has terms the expert hasn't accepted in their current version. */
  termsAccepted?: boolean;
  acceptedVersion?: string;
  acceptedAt?: string;
  /** What the expert wrote when they accepted. */
  acceptedComments?: { comments?: { clauseId: string; label: string; text: string }[]; note?: string };
  fullName: string;
  phoneMasked: string;
  locked: boolean;
  onAccepted?: () => void;
}) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [commenting, setCommenting] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, start] = useSafeTransition();
  const hasTerms = Boolean(plan?.terms?.trim());
  const ownText = signup && agreementText?.basedOn === agreement.version ? agreementText.body : undefined;
  const current = acceptedVersion === agreement.version && termsAccepted;
  const all = agreement.clauses.every((c) => ticked.includes(c.id)) && (!hasTerms || ticked.includes("plan_terms"));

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
        clauses: ticked.filter((t) => t !== "plan_terms"),
        code,
        termsVersion: hasTerms ? (plan?.termsVersion ?? 1) : undefined,
        comments: { clauses: comments, note },
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Agreement accepted");
      setCode("");
      setTicked([]);
      setSent(false);
      setComments({});
      setCommenting([]);
      setNote("");
      onAccepted?.();
    });

  const written = [...(acceptedComments?.comments ?? []).map((c) => [c.label, c.text] as const), ...(acceptedComments?.note ? [["Overall", acceptedComments.note] as const] : [])];

  return (
    <StepCard
      title="Agreement and commercials"
      intro={
        signup
          ? "Your commercials and the partner agreement start from FUYL's standard. Change any commercial value or the agreement wording to propose your own; FUYL reviews it with your application. Then tick each key clause (add a comment on any you want to raise) and accept with a code sent to your phone. We record your name, the time, IP address and device."
          : "Your commission card and the partner agreement. Tick each key clause and accept with a code sent to your phone. We record your name, the time, IP address and device."
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div>
          <h3 className="mb-3 text-[17px] font-semibold">Your commercials</h3>
          {signup ? (
            <CommercialsEditor plan={plan} standard={standard} tds={agreement.tds} locked={locked} accepted={Boolean(acceptedVersion)} onSaved={onAccepted} />
          ) : (
            <PlanCard plan={plan} tds={agreement.tds} />
          )}
          {plan ? <PlanTerms plan={plan} /> : null}
        </div>
        <div className="min-w-0">
          {signup ? (
            <AgreementTextEditor agreement={agreement} own={ownText} locked={locked} accepted={Boolean(acceptedVersion)} onSaved={onAccepted} />
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-[17px] font-semibold">{agreement.title}</h3>
                <PrintLink version={agreement.version} />
              </div>
              <AgreementBody text={agreement.body} />
            </>
          )}
        </div>
      </div>

      {current ? (
        <div className="mt-6 space-y-3">
          <p className="flex items-center gap-2 rounded-xl bg-mint p-5 text-[16px] text-mint-ink">
            <CheckCircle2 className="size-5 shrink-0" aria-hidden />
            Accepted by {fullName || "you"}
            {acceptedAt ? ` on ${dayMonthLong(acceptedAt)}` : ""}.
          </p>
          {written.length ? (
            <div className="rounded-xl border border-line bg-white/70 p-4 text-[15px]">
              <p className="font-semibold">Your comments for FUYL</p>
              <dl className="mt-2 space-y-2">
                {written.map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="whitespace-pre-line">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </div>
      ) : locked ? null : (
        <div className="mt-6 space-y-4">
          {acceptedVersion && acceptedVersion !== agreement.version ? (
            <p className="rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">
              FUYL updated the partner agreement. Please read it and accept it again.
            </p>
          ) : acceptedVersion && !termsAccepted ? (
            <p className="rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">
              Your commission plan has new terms ({plan?.name}). Please read them and accept again. Payouts wait until you do.
            </p>
          ) : null}
          <fieldset className="space-y-3">
            <legend className="mb-2 text-[17px] font-semibold">Key clauses</legend>
            {agreement.clauses.map((c) => {
              const open = commenting.includes(c.id);
              return (
                <div key={c.id} className="rounded-xl bg-muted/60 p-4 text-[16px]">
                  <div className="flex flex-wrap items-start gap-3">
                    <label className="flex min-w-0 flex-1 items-start gap-3">
                      <Checkbox
                        className="mt-0.5 size-5 rounded"
                        checked={ticked.includes(c.id)}
                        onCheckedChange={(v) => setTicked((t) => (v ? [...t, c.id] : t.filter((x) => x !== c.id)))}
                      />
                      <span>{c.label}</span>
                    </label>
                    {signup ? (
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setCommenting((x) => (open ? x.filter((y) => y !== c.id) : [...x, c.id]))}
                        className="inline-flex items-center gap-1.5 text-[15px] font-medium text-pine hover:underline"
                      >
                        <MessageSquare className="size-4" aria-hidden />
                        {open ? "Hide comment" : comments[c.id] ? "Edit comment" : "Add a comment"}
                      </button>
                    ) : null}
                  </div>
                  {open ? (
                    <Textarea
                      aria-label={`Comment on: ${c.label}`}
                      value={comments[c.id] ?? ""}
                      onChange={(e) => setComments((x) => ({ ...x, [c.id]: e.target.value }))}
                      maxLength={1000}
                      rows={3}
                      placeholder="What would you like FUYL to know or change about this clause?"
                      className="mt-3 bg-white/80 text-[15px]"
                    />
                  ) : null}
                </div>
              );
            })}
            {hasTerms ? (
              <label className="flex items-start gap-3 rounded-xl bg-muted/60 p-4 text-[16px]">
                <Checkbox
                  className="mt-0.5 size-5 rounded"
                  checked={ticked.includes("plan_terms")}
                  onCheckedChange={(v) => setTicked((t) => (v ? [...t, "plan_terms"] : t.filter((x) => x !== "plan_terms")))}
                />
                <span>I have read and accept the {plan?.name} terms.</span>
              </label>
            ) : null}
          </fieldset>
          {signup ? (
            <div className="space-y-2">
              <Label htmlFor="agreement-note" className="text-[16px] font-semibold">
                Anything else for FUYL? <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea id="agreement-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} className="bg-white/80 text-[15px]" />
              <p className="text-sm text-muted-foreground">Your comments go to FUYL with your application. The agreement wording stays as written unless FUYL changes it.</p>
            </div>
          ) : null}
          <div className="flex flex-wrap items-end gap-3">
            <Button type="button" variant="outline" size="xl" disabled={!all || pending || !fullName} onClick={send} className="h-14 rounded-xl border border-forest/25">
              {sent ? "Resend code" : `Send code to ${phoneMasked}`}
            </Button>
            {sent ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="agreement-otp" className="text-[15px] font-semibold">6-digit code</Label>
                  <Input
                    id="agreement-otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    className={cn(inputCls, "w-40 tracking-[0.3em]")}
                  />
                </div>
                <Button type="button" size="xl" disabled={pending || code.length !== 6 || !all} onClick={accept} className="h-14 rounded-xl px-7">
                  I accept
                </Button>
              </>
            ) : null}
          </div>
          {!fullName ? <p className="text-[15px] text-rose-ink">Add your full name in step 1 first. It goes on the agreement.</p> : null}
          {!all ? <p className="text-[15px] text-muted-foreground">Tick every clause to continue.</p> : null}
        </div>
      )}
    </StepCard>
  );
}

/* ------------------------------- Payout ---------------------------------- */

export function PayoutSummaryView({ payout }: { payout: PayoutSummary }) {
  const rows: [string, string | undefined][] = [
    ["Paid by", payout.method === "upi" ? "UPI" : "Bank transfer"],
    ...(payout.method === "upi"
      ? ([["UPI ID", payout.upiId]] as [string, string | undefined][])
      : ([
          ["Account holder", payout.accountName],
          ["Account", payout.bankLast4 ? `••••${payout.bankLast4}` : undefined],
          ["IFSC", payout.ifsc],
        ] as [string, string | undefined][])),
    ["PAN", payout.panLast4 ? `••••••${payout.panLast4}` : undefined],
    ["GSTIN", payout.gstin || "Not registered"],
    ["Billing address", payout.billingAddress],
  ];
  return (
    <dl className="divide-y divide-line rounded-xl border border-line bg-white/70 text-[15px]">
      {rows.map(([k, v]) => (
        <div key={k} className="grid gap-1 px-5 py-3 sm:grid-cols-[180px_minmax(0,1fr)]">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="font-medium break-words">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PayoutForm({
  payout,
  tds,
  onSaved,
  submitLabel = "Save payout details",
}: {
  payout: PayoutSummary | null;
  /** The current TDS settings, for the note under the form. */
  tds: { percent: number; threshold: number };
  onSaved?: () => void;
  submitLabel?: string;
}) {
  const [method, setMethod] = useState<"upi" | "bank">(payout?.method ?? "upi");
  const [pending, start] = useSafeTransition();
  const form = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const r = await savePayout(null, fd);
          if (!r.ok) return void toast.error(r.error);
          toast.success(r.message ?? "Saved");
          form.current?.querySelectorAll<HTMLInputElement>("input[data-secret]").forEach((i) => (i.value = ""));
          onSaved?.();
        });
      }}
      className="space-y-5"
    >
      <input type="hidden" name="method" value={method} />
      <fieldset>
        <legend className="mb-3 text-[16px] font-semibold">How should FUYL pay you?</legend>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup">
          {(["upi", "bank"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={method === m}
              onClick={() => setMethod(m)}
              className={cn("rounded-xl border p-4 text-left", method === m ? "border border-forest/25 bg-muted/60" : "border-line bg-white/70 hover:border-sage")}
            >
              <span className="block text-[17px] font-semibold">{m === "upi" ? "UPI" : "Bank transfer"}</span>
              <span className="block text-[15px] text-muted-foreground">{m === "upi" ? "Fastest. Paid to your UPI ID." : "NEFT to your account."}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        {method === "upi" ? (
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="upiId" className="text-[16px] font-semibold">UPI ID</Label>
            <Input id="upiId" name="upiId" defaultValue={payout?.upiId} placeholder="name@okbank" maxLength={60} className={inputCls} />
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="accountName" className="text-[16px] font-semibold">Account holder name</Label>
              <Input id="accountName" name="accountName" defaultValue={payout?.accountName} maxLength={80} className={inputCls} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ifsc" className="text-[16px] font-semibold">IFSC</Label>
              <Input id="ifsc" name="ifsc" defaultValue={payout?.ifsc} placeholder="HDFC0001234" maxLength={11} className={cn(inputCls, "uppercase")} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="accountNumber" className="text-[16px] font-semibold">
                Account number {payout?.bankLast4 ? <span className="font-normal text-muted-foreground">(saved ••••{payout.bankLast4}; enter it again to save changes)</span> : null}
              </Label>
              <Input id="accountNumber" name="accountNumber" data-secret inputMode="numeric" autoComplete="off" maxLength={18} className={inputCls} />
            </div>
          </>
        )}
        <div className="space-y-2">
          <Label htmlFor="pan" className="text-[16px] font-semibold">
            PAN {payout?.panLast4 ? <span className="font-normal text-muted-foreground">(saved ••••••{payout.panLast4}; enter again)</span> : null}
          </Label>
          <Input id="pan" name="pan" data-secret autoComplete="off" maxLength={10} placeholder="ABCDE1234F" className={cn(inputCls, "uppercase")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="gstin" className="text-[16px] font-semibold">
            GSTIN <span className="font-normal text-muted-foreground">(if registered)</span>
          </Label>
          <Input id="gstin" name="gstin" defaultValue={payout?.gstin} maxLength={15} placeholder="Optional" className={cn(inputCls, "uppercase")} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="billingAddress" className="text-[16px] font-semibold">Billing address</Label>
          <Input id="billingAddress" name="billingAddress" defaultValue={payout?.billingAddress} maxLength={300} autoComplete="street-address" className={inputCls} />
        </div>
      </div>
      <p className="text-[15px] text-muted-foreground">Your PAN and account number are stored encrypted. FUYL deducts {tdsText(tds)} (section 194H), and sends a statement with every payout.</p>
      <Button type="submit" size="xl" disabled={pending} className="h-14 rounded-xl px-7">
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}

export function PayoutStep({ payout, tds, locked, onSaved }: { payout: PayoutSummary | null; tds: { percent: number; threshold: number }; locked: boolean; onSaved: () => void }) {
  const [editing, setEditing] = useState(!payout);
  return (
    <StepCard title="Payout details" intro="Where FUYL sends your monthly commission.">
      {payout && (!editing || locked) ? (
        <div className="space-y-4">
          <PayoutSummaryView payout={payout} />
          {locked ? null : (
            <Button variant="outline" size="xl" onClick={() => setEditing(true)} className="rounded-xl">
              Change payout details
            </Button>
          )}
        </div>
      ) : locked ? (
        <p className="text-muted-foreground">No payout details were added.</p>
      ) : (
        <PayoutForm
          payout={payout}
          tds={tds}
          submitLabel="Save and continue"
          onSaved={() => {
            setEditing(false);
            onSaved();
          }}
        />
      )}
    </StepCard>
  );
}
