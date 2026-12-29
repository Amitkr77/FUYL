"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CodeSyncRow } from "@/server/shopify-discounts";
import { useAction } from "@/components/use-action";
import { ProfileForm, type ProfileInitial } from "@/components/join/profile-step";
import type { CommissionPlan, Expert } from "@/lib/domain/types";
import {
  addExtraCode,
  adminSaveProfile,
  approveExpert,
  archiveExpert,
  deleteExpertPermanently,
  markCodeCreated,
  removeExtraCode,
  requestChanges,
  restoreApplication,
  setDocumentVerified,
  setExpertStatus,
  syncCodesAction,
  unarchiveExpert,
} from "@/server/admin-actions";
import { ActButton, AskButton } from "./ui";


export function ReviewActions({ expert, plans, defaultPlanId, canApprove }: { expert: Expert; plans: CommissionPlan[]; defaultPlanId?: string; canApprove: boolean }) {
  // They're approved on the commission they accepted; to change it, the application goes back to them.
  const planId = defaultPlanId ?? "";
  const plan = plans.find((p) => p.id === planId);
  const [code, setCode] = useState("");
  const { pending, run } = useAction();
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Commission plan</p>
          <p className="flex h-11 items-center rounded-xl bg-muted/60 px-3 text-[15px]">{plan ? `${plan.name} (v${plan.version ?? 1})` : "No plan: set up the standard commercials first"}</p>
          <p className="text-[13px] text-muted-foreground">The commission they accepted. To change it, use Request changes.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="approve-code">Discount code (optional)</Label>
          <Input id="approve-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={expert.proposedCode ?? "Made from their name"} className="h-11 bg-white/70 font-mono" />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending || !canApprove || !planId} onClick={() => run(() => approveExpert(expert.id, { planId, code }))}>
          Approve
        </Button>
        <AskButton
          label="Request changes"
          title={`Send ${expert.fullName}'s profile back`}
          description="The whole application goes back to them to edit. They see this note on their signup, saying why it's on hold, and get it on WhatsApp and email."
          field="What needs to change"
          multiline
          submitLabel="Send back"
          onSubmit={(note) => requestChanges(expert.id, note)}
        />
        <AskButton
          label="Reject"
          variant="destructive"
          title={`Reject ${expert.fullName}'s application`}
          description="Their account is closed and they're emailed the reason."
          field="Reason"
          multiline
          submitLabel="Reject"
          onSubmit={(note) => setExpertStatus(expert.id, "suspended", note)}
        />
      </div>
      {!canApprove ? <p className="text-sm text-ember-ink">Their signup isn&apos;t complete yet (see the checklist), so it can&apos;t be approved.</p> : null}
    </div>
  );
}

type DeleteInfo = { orders: number; payouts: number; upcoming: number; past: number };

export function StatusActions({ expert, superAdmin = false, deleteInfo }: { expert: Expert; superAdmin?: boolean; deleteInfo?: DeleteInfo }) {
  const applicant = !expert.code;
  const router = useRouter();
  const [bookings, setBookings] = useState<"keep" | "delete">("keep");
  if (expert.archivedAt) {
    const word = (expert.fullName || "DELETE").trim();
    const calls = (deleteInfo?.upcoming ?? 0) + (deleteInfo?.past ?? 0);
    const money = (deleteInfo?.orders ?? 0) + (deleteInfo?.payouts ?? 0);
    const deleteChoice =
              money ? (
                <p className="rounded-xl bg-rose p-3 text-[14px] text-rose-ink">
                  {deleteInfo!.orders ? `${deleteInfo!.orders} order${deleteInfo!.orders === 1 ? "" : "s"}` : ""}
                  {deleteInfo!.orders && deleteInfo!.payouts ? " and " : ""}
                  {deleteInfo!.payouts ? `${deleteInfo!.payouts} payout${deleteInfo!.payouts === 1 ? "" : "s"}` : ""} are recorded against this profile, so it can&apos;t be deleted. Keep it archived.
                </p>
              ) : calls ? (
                <fieldset className="space-y-2 rounded-xl bg-sand p-3 text-[14px]">
                  <legend className="mb-1 font-semibold">
                    They have {calls} consultation booking{calls === 1 ? "" : "s"}
                    {deleteInfo!.upcoming ? ` (${deleteInfo!.upcoming} still to happen)` : ""}. Delete the bookings too?
                  </legend>
                  <label className="flex items-start gap-2">
                    <input type="radio" name="bookings" checked={bookings === "keep"} onChange={() => setBookings("keep")} className="mt-1" />
                    <span>
                      No, keep them.{" "}
                      {deleteInfo!.upcoming
                        ? "Upcoming bookings go back to the Consultation queue, flagged to assign to another expert; past ones stay, marked expert removed."
                        : "They stay as the customer's record, marked expert removed."}
                    </span>
                  </label>
                  <label className="flex items-start gap-2">
                    <input type="radio" name="bookings" checked={bookings === "delete"} onChange={() => setBookings("delete")} className="mt-1" />
                    <span>Yes, delete them too. Only if they were test bookings: the customers&apos; records go as well.</span>
                  </label>
                </fieldset>
              ) : null;
    return (
      <div className="flex flex-wrap gap-2">
        <ActButton action={() => unarchiveExpert(expert.id)}>Restore from archive</ActButton>
        {superAdmin ? (
          <AskButton
            label="Delete permanently"
            variant="destructive"
            title={`Delete ${expert.fullName || "this profile"} permanently`}
            description={
              <>
                For test users. Their profile, documents and files, agreement records, content, codes (in Shopify too) and sign-ins are deleted and can&apos;t be brought back. It&apos;s refused if any order, payout or consultation is recorded against them.
                <span className="mt-2 block font-medium">Type {word} to confirm.</span>
              </>
            }
            field="Type to confirm"
            placeholder={word}
            submitLabel="Delete permanently"
            onSubmit={async (typed) => {
              const r = await deleteExpertPermanently(expert.id, typed, calls ? bookings : undefined);
              if (r.ok) router.push(applicant ? "/admin/applications?status=archived" : "/admin/experts?status=archived");
              return r;
            }}
          >
            {deleteChoice}
          </AskButton>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      {expert.status !== "active" && expert.status !== "suspended" && expert.code ? <ActButton action={() => setExpertStatus(expert.id, "active", "")}>Reactivate</ActButton> : null}
      {expert.status === "suspended" && expert.code ? <ActButton action={() => setExpertStatus(expert.id, "active", "")}>Reactivate</ActButton> : null}
      {expert.status === "suspended" && applicant ? <ActButton action={() => restoreApplication(expert.id)}>Restore application</ActButton> : null}
      {expert.status === "active" ? (
        <AskButton
          label="Pause"
          title={`Pause ${expert.fullName}`}
          description="Paused experts keep their code and earnings but get no new consultation leads."
          field="Reason"
          submitLabel="Pause"
          onSubmit={(note) => setExpertStatus(expert.id, "paused", note)}
        />
      ) : null}
      {expert.status !== "suspended" ? (
        <AskButton
          label="Suspend"
          variant="destructive"
          title={`Suspend ${expert.fullName}`}
          description={
            applicant
              ? "Their application is put on hold: they're signed out and can't sign in until you restore it. They're emailed the reason."
              : "They're signed out and can't sign in, and their code is switched off. Earned commission is kept for payout."
          }
          field="Reason"
          multiline
          submitLabel="Suspend"
          onSubmit={(note) => setExpertStatus(expert.id, "suspended", note)}
        />
      ) : null}
      {expert.status === "suspended" || expert.status === "draft" || expert.status === "changes_requested" ? (
        <AskButton
          label="Archive"
          title={`Archive ${expert.fullName || "this profile"}`}
          description="Archived profiles leave the lists (find them under the Archived tab) and can't sign in. Nothing is deleted: orders, earnings and documents are kept, and you can restore it any time. They aren't told."
          field="Reason, for the team"
          multiline
          submitLabel="Archive"
          onSubmit={(note) => archiveExpert(expert.id, note)}
        />
      ) : null}
    </div>
  );
}

const SYNC_TONE = {
  synced: "bg-mint text-mint-ink",
  manual: "bg-mint text-mint-ink",
  failed: "bg-rose text-rose-ink",
  not_configured: "bg-ember-soft text-ember-ink",
} as const;

export function PlanAndCodes({ expert, sync = [], shopify = false }: { expert: Expert; sync?: CodeSyncRow[]; shopify?: boolean }) {
  const { pending, run } = useAction();
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-[15px] font-semibold">Codes</p>
        <div className="flex flex-wrap items-center gap-2">
          {expert.code ? <span className="rounded-full bg-forest px-3 py-1 font-mono text-sm text-white">{expert.code}</span> : null}
          {(expert.extraCodes ?? []).map((c) => (
            <span key={c} className="inline-flex items-center gap-1 rounded-full bg-mint px-3 py-1 font-mono text-sm text-mint-ink">
              {c}
              <button type="button" aria-label={`Remove ${c}`} onClick={() => window.confirm(`Remove ${c}? Customers can no longer use it${shopify ? ", and it's deleted from Shopify" : ""}.`) && run(() => removeExtraCode(expert.id, c))}>
                <X className="size-3.5" />
              </button>
            </span>
          ))}
          {expert.code ? (
            <AskButton
              label="+ Campaign code"
              title="Add a campaign code"
              description="Orders using it credit this expert. It's created in Shopify at the plan's customer discount."
              field="Code"
              placeholder="e.g. ANANYADIWALI"
              submitLabel="Add code"
              onSubmit={(c) => addExtraCode(expert.id, c)}
            />
          ) : (
            <span className="text-sm text-muted-foreground">Created when approved.</span>
          )}
        </div>
      </div>
      {expert.code ? (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[15px] font-semibold">In Shopify</p>
            <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => syncCodesAction(expert.id))}>
              Sync codes
            </Button>
          </div>
          {expert.welcomeHeldAt ? (
            <p className="mb-3 rounded-xl bg-ember-wash p-3 text-sm text-ember-ink">
              Welcome message held: it goes out automatically once {expert.code} is live in Shopify{shopify ? " (Sync codes, or the daily retry)" : " (tick it off below after creating it)"}.
            </p>
          ) : null}
          {!shopify ? (
            <p className="text-sm text-muted-foreground">
              Codes are created in Shopify by hand (automatic creation is off in Settings). Create each code at the plan&apos;s customer discount, then tick it off here.
            </p>
          ) : null}
          <ul className="space-y-1.5 text-sm">
            {[expert.code, ...(expert.extraCodes ?? [])].map((c) => {
              const row = sync.find((r) => r.code === c);
              const status = row?.status ?? "not_configured";
              const text =
                status === "synced"
                  ? `${row!.active ? "Live" : "Turned off"} at ${row!.percent}% off`
                  : status === "manual"
                    ? `Created by hand at ${row!.percent}% off`
                    : status === "failed"
                      ? `Failed: ${row?.error ?? "unknown error"}`
                      : shopify
                        ? "Not synced yet"
                        : `To create in Shopify at ${row?.percent ?? "the plan's"}% off`;
              return (
                <li key={c} className="flex flex-wrap items-center gap-2">
                  <span className="font-mono">{c}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[12.5px] ${SYNC_TONE[status]}`}>{text}</span>
                  {!shopify && status === "not_configured" ? (
                    <ActButton action={() => markCodeCreated(expert.id, c)} confirm={`Is ${c} live in Shopify at ${row?.percent ?? ""}% off?`}>
                      Mark created in Shopify
                    </ActButton>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function VerifyToggle({ id, verified }: { id: string; verified: boolean }) {
  return (
    <ActButton action={() => setDocumentVerified(id, !verified)} variant={verified ? "ghost" : "outline"}>
      {verified ? "Unverify" : "Mark verified"}
    </ActButton>
  );
}

export function AdminProfileEditor({ expert }: { expert: ProfileInitial & { id: string } }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        Edit profile
      </Button>
    );
  return <ProfileForm initial={expert} mode="admin" save={(fd) => adminSaveProfile(expert.id, fd)} onSaved={() => setOpen(false)} />;
}
