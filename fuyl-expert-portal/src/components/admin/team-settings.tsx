"use client";

import { Button, buttonVariants } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import type { AdminUser, Settings } from "@/lib/domain/types";
import { addAdmin, disconnectGoogleAction, saveSettings, setAdminEmail, updateAdmin } from "@/server/admin-actions";
import type { CalendarStatus } from "@/server/calendar";
import { dayMonthLong } from "@/lib/format";
import { ActButton, AskButton } from "./ui";

const field = "h-11 w-full rounded-xl border border-line bg-white/70 px-3 text-[15px]";

export function AddAdminForm() {
  const { pending, run } = useAction();
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_160px_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        const el = e.currentTarget;
        const fd = new FormData(el);
        run(() => addAdmin(fd), () => el.reset());
      }}
    >
      <label className="text-[14px]">
        <span className="mb-1 block text-muted-foreground">Name</span>
        <input name="name" className={field} required />
      </label>
      <label className="text-[14px]">
        <span className="mb-1 block text-muted-foreground">Mobile (sign-in)</span>
        <input name="phone" inputMode="numeric" className={field} required placeholder="98765 43210" />
      </label>
      <label className="text-[14px]">
        <span className="mb-1 block text-muted-foreground">Email (alerts, tests)</span>
        <input name="email" type="email" className={field} />
      </label>
      <label className="text-[14px]">
        <span className="mb-1 block text-muted-foreground">Role</span>
        <select name="role" className={field} defaultValue="admin">
          <option value="admin">Admin</option>
          <option value="super_admin">Super admin</option>
        </select>
      </label>
      <Button type="submit" disabled={pending} className="h-11">
        Add
      </Button>
    </form>
  );
}

function EmailButton({ a }: { a: AdminUser }) {
  return (
    <AskButton
      label={a.email ? "Change email" : "Add email"}
      title={`${a.name}'s email`}
      description="Used for test emails and team alerts. Leave empty to remove it."
      field="Email"
      placeholder="name@fuyl.in"
      optional
      initial={a.email ?? ""}
      onSubmit={(v) => setAdminEmail(a.id, v)}
    />
  );
}

export function AdminRowActions({ a, self }: { a: AdminUser; self: boolean }) {
  if (self)
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="text-[14px] text-muted-foreground">You</span>
        <EmailButton a={a} />
      </div>
    );
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <EmailButton a={a} />
      <ActButton
        action={() => updateAdmin(a.id, { role: a.role === "super_admin" ? "admin" : "super_admin" })}
        confirm={a.role === "super_admin" ? `Make ${a.name} an admin? They lose access to Team, Settings, plans and payout approval.` : `Make ${a.name} a super admin? They can change plans, settings, the team and approve payouts.`}
      >
        {a.role === "super_admin" ? "Make admin" : "Make super admin"}
      </ActButton>
      <ActButton
        action={() => updateAdmin(a.id, { active: !a.active })}
        variant={a.active ? "ghost" : "outline"}
        confirm={a.active ? `Remove ${a.name}'s access? They are signed out now.` : undefined}
      >
        {a.active ? "Remove access" : "Restore access"}
      </ActButton>
    </div>
  );
}

function Field({ name, label, hint, value, type = "number" }: { name: keyof Settings; label: string; hint: string; value?: string | number; type?: string }) {
  return (
    <label className="block text-[14px]">
      <span className="mb-1 block font-medium">{label}</span>
      <input name={name} type={type} defaultValue={value ?? ""} className={field} step={type === "number" ? "any" : undefined} />
      <span className="mt-1 block text-[13px] text-muted-foreground">{hint}</span>
    </label>
  );
}

export function SettingsForm({ s }: { s: Settings }) {
  const { pending, run } = useAction();
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => saveSettings(fd));
      }}
    >
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-[17px] font-semibold">Free Consultations</legend>
        <Field name="holdHours" label="Hold an unconfirmed slot for (hours)" hint="After this the slot opens again and the team is alerted." value={s.holdHours} />
        <Field name="confirmWithin" type="text" label="Confirmation promise shown to visitors" hint='For example "4 working hours". Shown on the booking page.' value={s.confirmWithin} />
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-[17px] font-semibold">Attribution and payouts</legend>
        <Field name="attributionDays" label="Credit a consultation lead's order within (days)" hint="Orders by a visitor this long after their call go to the expert." value={s.attributionDays} />
        <Field name="payoutDay" label="Payout day of the month" hint="Shown to experts; prepare the batch a few days before." value={s.payoutDay} />
        <Field name="tdsPercent" label="TDS rate (%)" hint="Section 194H. Confirm with your CA." value={s.tdsPercent} />
        <Field name="tdsThreshold" label="TDS threshold per financial year (₹)" hint="TDS starts once an expert's commission in the year passes this, with catch-up on the earlier amount." value={s.tdsThreshold} />
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-[17px] font-semibold">Team alerts</legend>
        <Field name="adminAlertEmail" type="email" label="Alert email" hint="New requests, expired holds and new applications." value={s.adminAlertEmail} />
        <Field name="adminAlertPhone" type="text" label="Alert WhatsApp number" hint="Optional. Gets the same alerts on WhatsApp." value={s.adminAlertPhone?.replace(/^\+91/, "")} />
        <Field name="supportWhatsapp" type="text" label="WhatsApp number for experts" hint="“Message us on WhatsApp” on How it works opens this. Leave empty to hide the button." value={s.supportWhatsapp?.replace(/^\+91/, "")} />
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-[17px] font-semibold">Customer support</legend>
        <Field name="supportEmail" type="email" label="Support email" hint="Help requests arrive here, and customers' replies come back here." value={s.supportEmail} />
        <Field name="supportReplyWithin" type="text" label="We reply within" hint='Promised to customers, e.g. "1 working day".' value={s.supportReplyWithin} />
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mb-3 text-[17px] font-semibold">Shopify discount codes</legend>
        <label className="flex items-start gap-3 text-[15px]">
          <input type="checkbox" name="shopifyAutoCodes" defaultChecked={s.shopifyAutoCodes} className="mt-1 size-4" />
          <span>
            Create and update expert codes in Shopify automatically
            <span className="block text-sm text-muted-foreground">
              Off: the FUYL team creates each code in Shopify by hand and ticks it off on the expert&apos;s page. On: needs SHOPIFY_STORE_DOMAIN and SHOPIFY_ADMIN_TOKEN.
            </span>
          </span>
        </label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mb-3 text-[17px] font-semibold">Consultation feedback</legend>
        <label className="flex items-start gap-3 text-[15px]">
          <input type="checkbox" name="expertsSeeFeedbackComments" defaultChecked={s.expertsSeeFeedbackComments} className="mt-1 size-4" />
          <span>
            Let experts read their customers&apos; comments
            <span className="block text-sm text-muted-foreground">
              Experts always see their average rating. On: they also see each rating with its comment and tags, without the customer&apos;s name or number.
            </span>
          </span>
        </label>
      </fieldset>
      <Button type="submit" disabled={pending}>
        Save settings
      </Button>
    </form>
  );
}

/** Admin → Settings: how consultation Meet links get made. */
export function GoogleCalendarCard({ status, redirectUri, result }: { status: CalendarStatus; redirectUri: string; result?: { ok: boolean; reason?: string } }) {
  return (
    <div className="space-y-3 text-[15px]">
      {result ? (
        <p className={result.ok ? "rounded-xl bg-muted/60 p-3" : "rounded-xl bg-rose p-3 text-rose-ink"} role="status">
          {result.ok ? "Google account connected. Confirming a video call now creates the Meet link and calendar invite." : `Couldn't connect: ${result.reason ?? "Google sign-in failed."}`}
        </p>
      ) : null}
      {status.mode === "service_account" ? (
        <>
          <p>Connected through the Google Workspace service account. Confirming a video call creates the Meet link and sends the calendar invite.</p>
          <MeetRoomLine meet={status.meet} />
        </>
      ) : status.mode === "oauth" ? (
        <>
          <p>
            Connected as <span className="font-medium">{status.email ?? "a Google account"}</span> since {dayMonthLong(status.connectedAt)}. Confirming a video call creates
            the event on this account&apos;s calendar with a Meet link, and invites the customer and the expert.
          </p>
          <MeetRoomLine meet={status.meet} />
          {status.meetOpen ? null : (
            <p className="rounded-xl bg-ember-wash p-3 text-ember-ink">
              Reconnect to let the customer and the expert each join the call without waiting to be let in. Google will ask for one more permission, to create Meet rooms.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <a href="/api/admin/google/connect" className={buttonVariants({ size: "sm", variant: status.meetOpen ? "outline" : "default" })}>
              Reconnect Google account
            </a>
            <ActButton action={disconnectGoogleAction} confirm="Disconnect Google? Confirming calls will ask for a meeting link until you connect again.">
              Disconnect
            </ActButton>
          </div>
        </>
      ) : status.canConnect ? (
        <>
          <p className="text-muted-foreground">
            Not connected, so confirming a video call asks for a meeting link. Connect the Google account that should host the calls, ideally a shared one such as
            admin@fuyl.in, not a personal account.
          </p>
          <a href="/api/admin/google/connect" className={buttonVariants({ size: "sm" })}>
            Connect Google account
          </a>
        </>
      ) : (
        <p className="text-muted-foreground">
          Not set up. Add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET from a Google Cloud OAuth client, with this redirect URI:{" "}
          <span className="break-all font-medium text-foreground">{redirectUri}</span>. The README has the steps.
        </p>
      )}
    </div>
  );
}

/** Whether the last confirmed call got an open Meet room (anyone with the link joins straight away). */
function MeetRoomLine({ meet }: { meet?: { ok: boolean; at: string; error?: string } }) {
  if (!meet) return <p className="text-muted-foreground">Open Meet rooms: not tried yet. The next confirmed video call will show here whether it worked.</p>;
  return meet.ok ? (
    <p>Open Meet rooms are working: the customer and the expert can each join without waiting. Last checked {dayMonthLong(meet.at)}.</p>
  ) : (
    <p className="rounded-xl bg-rose p-3 text-rose-ink">
      The last call ({dayMonthLong(meet.at)}) got a normal Meet link, where people may have to wait to be let in. Google said: {meet.error}. Check that the Google Meet REST API is turned on
      in Google Cloud, then reconnect.
    </p>
  );
}
