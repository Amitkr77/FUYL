"use client";

import { approveBatchAction, bulkUtrAction, discardBatchAction, generateBatchAction, markFailedAction, markPaidAction } from "@/server/admin-actions";
import { ActButton, AskButton } from "./ui";

export function GenerateBatch() {
  return (
    <ActButton variant="default" size="default" action={generateBatchAction}>
      Prepare this month&apos;s batch
    </ActButton>
  );
}

export function BatchActions({ id, status, superAdmin, unpaid }: { id: string; status: string; superAdmin: boolean; unpaid: number }) {
  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" ? (
        <>
          {superAdmin ? (
            <ActButton variant="default" action={() => approveBatchAction(id)} confirm="Approve this batch for payment? Amounts are locked after this.">
              Approve batch
            </ActButton>
          ) : (
            <span className="self-center text-[14px] text-muted-foreground">A super admin approves the batch.</span>
          )}
          <ActButton action={() => discardBatchAction(id)} confirm="Discard this batch? Its orders go back into the pool.">
            Discard
          </ActButton>
        </>
      ) : null}
      {status === "approved" && unpaid > 0 ? (
        <>
          {superAdmin ? (
            <a href={`/api/admin/payouts/${id}/bank`} className="inline-flex h-8 items-center rounded-lg border border-line bg-white/70 px-3 text-[14px] font-medium hover:bg-sand">
              Download bank file (CSV)
            </a>
          ) : null}
          <AskButton
            label="Paste UTRs"
            title="Mark several paid"
            description="One per line: the expert's code (or payout id), then the UTR, separated by a comma or tab. You can paste straight from the bank's report."
            field="Code, UTR"
            placeholder={"ANANYA10, HDFCN52024061512345\nRAHUL10, HDFCN52024061512346"}
            multiline
            submitLabel="Mark paid"
            onSubmit={(v) => bulkUtrAction(id, v)}
          />
        </>
      ) : null}
    </div>
  );
}

export function PayoutRowActions({ id, name }: { id: string; name: string }) {
  return (
    <div className="flex justify-end gap-2">
      <AskButton label="Mark paid" variant="default" title={`Mark ${name} paid`} description="Their statement and a WhatsApp go out with this UTR." field="UTR" placeholder="HDFCN52024061512345" submitLabel="Mark paid" onSubmit={(v) => markPaidAction(id, v)} />
      <AskButton
        label="Failed"
        title={`Payment to ${name} failed`}
        description="The commission goes back into the pool and is paid in next month's batch. Ask them to check their payout details."
        field="What happened"
        placeholder="Account closed / IFSC wrong / UPI ID invalid"
        submitLabel="Mark failed"
        onSubmit={(v) => markFailedAction(id, v)}
      />
    </div>
  );
}
