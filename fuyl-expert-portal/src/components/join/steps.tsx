"use client";

import { CheckCircle2, Download, FileText, Loader2, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useSafeTransition } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DocumentType, ExpertDocument, Profession } from "@/lib/domain/types";
import { inr } from "@/lib/format";
import { DOC_HINT, DOC_LABEL, UPLOADABLE_DOCS, requiredDocs } from "@/lib/signup";
import { DOC_LIMIT_MB } from "@/lib/limits";
import { cn } from "@/lib/utils";
import type { PayoutSummary } from "@/server/queries";
import { deleteDocument, savePayout, uploadDocument } from "@/server/signup-actions";

const inputCls = "h-14 rounded-xl bg-white/70 px-4 text-[17px]";

export function StepCard({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="glass rounded-[20px] p-4 sm:p-7">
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
  compact,
}: {
  profession: Profession;
  documents: ExpertDocument[];
  locked: boolean;
  /** A narrow column beside the profile: shorter intro, tighter rows. */
  compact?: boolean;
}) {
  const required = requiredDocs(profession);
  // Older applications may still hold a cancelled cheque; show it so it can be removed.
  const legacy: DocumentType[] = documents.some((d) => d.type === "cheque") ? ["cheque"] : [];
  const types: DocumentType[] = [...required, ...UPLOADABLE_DOCS.filter((t) => !required.includes(t)), ...legacy];
  if (compact)
    return (
      <section className="glass rounded-[20px] p-5 sm:p-6">
        <h2 className="text-[17px] font-semibold">Documents</h2>
        <p className="mt-1 text-[14px] text-muted-foreground">PDF or photo, up to {DOC_LIMIT_MB} MB each. Seen only by FUYL&apos;s review team.</p>
        <ul className="mt-4 divide-y divide-line rounded-2xl bg-white/60 ring-1 ring-line">
          {types.map((t) => (
            <DocRow key={t} type={t} required={required.includes(t)} files={documents.filter((d) => d.type === t)} locked={locked} compact />
          ))}
        </ul>
      </section>
    );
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

function DocRow({ type, required, files, locked, compact }: { type: DocumentType; required: boolean; files: ExpertDocument[]; locked: boolean; compact?: boolean }) {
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
  const remove = (id: string, name: string) => {
    if (!window.confirm(`Remove ${name}?`)) return;
    start(async () => {
      const r = await deleteDocument(id);
      if (r.ok) toast.success("Removed");
      else toast.error(r.error);
    });
  };

  return (
    <li className={cn("flex flex-wrap items-center gap-3", compact ? "px-3.5 py-3" : "px-5 py-3.5")}>
      <span className={cn("mt-0.5 grid shrink-0 place-items-center rounded-full", compact ? "size-7" : "size-9", has ? "bg-mint text-mint-ink" : "bg-sand text-muted-foreground")}>
        {has ? <CheckCircle2 className="size-4" aria-hidden /> : <FileText className="size-4" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("font-semibold", compact ? "text-[15px] leading-snug" : "text-[17px]")}>
          {DOC_LABEL[type]}{" "}
          {type === "cheque" ? (
            <span className="text-sm font-normal text-muted-foreground">No longer needed</span>
          ) : required ? (
            <span className="text-sm font-medium text-ember-ink">Required</span>
          ) : (
            <span className="text-sm font-normal text-muted-foreground">Optional</span>
          )}
        </p>
        {DOC_HINT[type] && !compact ? <p className="mt-1 text-[15px] text-muted-foreground">{DOC_HINT[type]}</p> : null}
        {files.map((f) => (
          <div key={f.id} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
            <a href={`/api/documents/${f.id}`} target="_blank" rel="noopener" className="inline-flex min-w-0 items-center gap-1.5 font-medium text-pine underline-offset-4 hover:underline">
              <Download className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{f.filename}</span>
            </a>
            <span className="text-muted-foreground">{kb(f.size)}</span>
            {locked ? null : (
              <button type="button" onClick={() => remove(f.id, f.filename)} disabled={pending} className="inline-flex items-center gap-1 text-muted-foreground hover:text-rose-ink" aria-label={`Remove ${f.filename}`}>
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
          <Button type="button" variant="outline" size={compact ? "sm" : "lg"} disabled={pending} onClick={() => input.current?.click()} className="rounded-xl">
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

export function PayoutStep({
  payout,
  tds,
  locked,
  onSaved,
  onSkip,
}: {
  payout: PayoutSummary | null;
  tds: { percent: number; threshold: number };
  locked: boolean;
  onSaved: () => void;
  /** Payout details can wait: carry on without them. */
  onSkip?: () => void;
}) {
  const [editing, setEditing] = useState(!payout);
  return (
    <StepCard
      title="Payout details"
      intro="Where FUYL sends your monthly commission."
    >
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
      {onSkip && !locked ? (
        <button type="button" onClick={onSkip} className="mt-4 inline-flex min-h-11 items-center text-[16px] font-medium text-pine hover:underline">
          Add them later and continue
        </button>
      ) : null}
    </StepCard>
  );
}
