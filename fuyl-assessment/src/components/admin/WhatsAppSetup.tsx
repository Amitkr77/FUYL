"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Copy, ExternalLink, FileText } from "lucide-react";
import type { WhatsAppView } from "@/lib/whatsapp/settings";
import {
  checkWhatsAppConnectionAction,
  createWhatsAppTemplateAction,
  saveWhatsAppSettingsAction,
  sendWhatsAppTestAction,
  syncWhatsAppTemplateAction,
} from "@/app/admin/whatsapp-actions";
import { Badge, Card, Field, btn, fmtDate, inputCls } from "./ui";

type Tone = "neutral" | "good" | "warn" | "bad" | "info";
type Msg = { tone: "ok" | "error"; text: string } | null;

const TEMPLATE_TONE: Record<string, Tone> = { APPROVED: "good", PENDING: "warn", IN_APPEAL: "warn", REJECTED: "bad", DISABLED: "bad", PAUSED: "bad", NOT_FOUND: "neutral" };
const TEMPLATE_LABEL: Record<string, string> = { APPROVED: "Approved", PENDING: "In review", IN_APPEAL: "In appeal", REJECTED: "Rejected", DISABLED: "Disabled", PAUSED: "Paused", NOT_FOUND: "Not on Meta" };

interface Props {
  view: WhatsAppView;
  live: boolean;
  webhookUrl: string;
  template: { body: string; footer: string; button: string; buttonBase: string };
}

export function WhatsAppSetup({ view, live, webhookUrl, template }: Props) {
  return (
    <div className="space-y-6">
      <SettingsForm view={view} live={live} />
      <TemplateCard view={view} template={template} />
      <div className="grid gap-6 lg:grid-cols-2">
        <UpdatesCard view={view} webhookUrl={webhookUrl} />
        <TestCard view={view} />
      </div>
      <Guide webhookUrl={webhookUrl} />
    </div>
  );
}

function Status({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p role="status" className={`text-sm ${msg.tone === "ok" ? "text-teal-deep" : "text-[#a3301e]"}`}>
      {msg.text}
    </p>
  );
}

/** Run a server action with a pending state and a result line. */
function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<Msg>(null);
  const run = (fn: () => Promise<{ ok: true; text: string } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { tone: "ok", text: r.text } : { tone: "error", text: r.error });
      router.refresh();
    });
  return { pending, msg, run };
}

// ─── Connection details ─────────────────────────────────────────────────────

function SettingsForm({ view, live }: { view: WhatsAppView; live: boolean }) {
  const router = useRouter();
  const [f, setF] = useState({
    enabled: view.enabled,
    businessPhone: view.businessPhone,
    phoneNumberId: view.phoneNumberId,
    wabaId: view.wabaId,
    appId: view.appId,
    apiVersion: view.apiVersion,
    templateName: view.templateName,
    templateLanguage: view.templateLanguage,
  });
  const [accessToken, setAccessToken] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const check = useAction();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const err = (k: string) => issues[k];

  const save = () =>
    start(async () => {
      const r = await saveWhatsAppSettingsAction({ ...f, ...(accessToken ? { accessToken } : {}), ...(appSecret ? { appSecret } : {}) });
      if (r.ok) {
        setIssues({});
        setAccessToken("");
        setAppSecret("");
        setMsg({ tone: "ok", text: "Saved." });
        router.refresh();
      } else {
        setIssues(Object.fromEntries((r.issues ?? []).map((i) => [i.path, i.message])));
        setMsg({ tone: "error", text: r.error });
      }
    });

  return (
    <Card
      title="Connection"
      actions={
        view.phone ? (
          <span className="text-xs text-muted">
            {view.phone.verifiedName ?? "Number"} · {view.phone.display ?? view.phoneNumberId}
            {view.phone.quality ? ` · quality ${view.phone.quality.toLowerCase()}` : ""} · checked {fmtDate(view.phone.checkedAt)}
          </span>
        ) : (
          <span className="text-xs text-muted">Not checked yet</span>
        )
      }
    >
      <label className={`mb-6 flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${f.enabled ? "border-forest bg-sage/40" : "border-line bg-white"}`}>
        <input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} className="mt-1 accent-forest" />
        <span>
          <span className="block font-medium text-forest">Send reports on WhatsApp</span>
          <span className="text-xs text-muted">
            {live
              ? "On: every new report is sent on WhatsApp as well as by email."
              : "Switch on once the template is approved and a test message has arrived. Until then nothing is sent and deliveries show as “logged”."}
          </span>
        </span>
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business WhatsApp number" hint="For reference: the number customers see (the same one the expert portal uses)." error={err("businessPhone")}>
          <input value={f.businessPhone} onChange={set("businessPhone")} className={inputCls} />
        </Field>
        <Field label="Phone number ID" hint="Expert portal: WHATSAPP_PHONE_NUMBER_ID (guide step 1)." error={err("phoneNumberId")}>
          <input value={f.phoneNumberId} onChange={set("phoneNumberId")} inputMode="numeric" placeholder="e.g. 106540352242922" className={inputCls} aria-invalid={Boolean(err("phoneNumberId"))} />
        </Field>
        <Field label="WhatsApp Business Account ID" hint="Expert portal: WHATSAPP_BUSINESS_ACCOUNT_ID (guide step 1)." error={err("wabaId")}>
          <input value={f.wabaId} onChange={set("wabaId")} inputMode="numeric" placeholder="e.g. 102290129340398" className={inputCls} aria-invalid={Boolean(err("wabaId"))} />
        </Field>
        <Field label="App ID" hint="Top of the Meta app dashboard (guide step 2). Needed only to create the template." error={err("appId")}>
          <input value={f.appId} onChange={set("appId")} inputMode="numeric" placeholder="e.g. 1234567890123456" className={inputCls} aria-invalid={Boolean(err("appId"))} />
        </Field>
        <Field
          label="Access token"
          hint={
            view.unreadable.includes("accessToken")
              ? "The saved token can't be read (SESSION_SECRET changed). Paste it again."
              : view.hasAccessToken
                ? `Saved (${view.accessTokenHint}). Leave blank to keep it; paste a new one to replace it.`
                : "Expert portal: WHATSAPP_TOKEN (guide step 1). Stored encrypted; never shown again."
          }
        >
          <input type="password" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} autoComplete="off" placeholder={view.hasAccessToken ? "••••••••  (saved)" : "EAAG…"} className={inputCls} />
        </Field>
        <Field
          label="App secret"
          hint={
            view.unreadable.includes("appSecret")
              ? "The saved secret can't be read (SESSION_SECRET changed). Paste it again."
              : view.hasAppSecret
                ? "Saved. Leave blank to keep it."
                : "Expert portal: WHATSAPP_APP_SECRET (guide step 1). Checks that forwarded updates really come from Meta."
          }
        >
          <input type="password" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} autoComplete="off" placeholder={view.hasAppSecret ? "••••••••  (saved)" : ""} className={inputCls} />
        </Field>
        <Field label="Template name" hint="Lower case and underscores. Change it only to create a new template." error={err("templateName")}>
          <input value={f.templateName} onChange={set("templateName")} className={inputCls} aria-invalid={Boolean(err("templateName"))} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Template language" hint="en = English" error={err("templateLanguage")}>
            <input value={f.templateLanguage} onChange={set("templateLanguage")} className={inputCls} aria-invalid={Boolean(err("templateLanguage"))} />
          </Field>
          <Field label="Graph API version" hint="Meta's API version" error={err("apiVersion")}>
            <input value={f.apiVersion} onChange={set("apiVersion")} className={inputCls} aria-invalid={Boolean(err("apiVersion"))} />
          </Field>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending} className={btn("primary")} onClick={save}>
          {pending ? "Saving…" : "Save details"}
        </button>
        <button
          type="button"
          disabled={check.pending}
          className={btn("secondary")}
          onClick={() =>
            check.run(async () => {
              const r = await checkWhatsAppConnectionAction();
              return r.ok ? { ok: true, text: r.message } : r;
            })
          }
        >
          {check.pending ? "Checking…" : "Check connection"}
        </button>
        <Status msg={msg} />
        <Status msg={check.msg} />
      </div>

    </Card>
  );
}

// ─── Template ───────────────────────────────────────────────────────────────

function TemplateCard({ view, template }: { view: WhatsAppView; template: Props["template"] }) {
  const create = useAction();
  const sync = useAction();
  const t = view.template;
  const preview = template.body.replace("{{1}}", "Priya").replace("{{2}}", "72");
  const moved = t?.buttonBase && t.buttonBase !== template.buttonBase;

  return (
    <Card
      title="Message template"
      actions={
        t ? (
          <span className="flex items-center gap-2 text-xs text-muted">
            <Badge tone={TEMPLATE_TONE[t.status] ?? "neutral"}>{TEMPLATE_LABEL[t.status] ?? t.status}</Badge>
            {t.category && <span>{t.category.toLowerCase()}</span>}
            <span>synced {fmtDate(t.syncedAt)}</span>
          </span>
        ) : (
          <Badge>Not created yet</Badge>
        )
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]">
        {/* What customers receive */}
        <div className="rounded-2xl bg-[#e7ddd3] p-4">
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <div className="flex items-center gap-2 rounded-lg bg-[#f2f2f2] p-3 text-xs text-forest">
              <FileText className="h-5 w-5 shrink-0 text-[#d9534f]" aria-hidden /> FUYL-Wellness-Report.pdf
            </div>
            <p className="whitespace-pre-line px-1 pt-2 text-[13px] leading-snug text-[#111b21]">{preview}</p>
            <p className="px-1 pt-1 text-[11px] text-[#667781]">{template.footer}</p>
            <div className="mt-2 flex items-center justify-center gap-1.5 border-t border-[#e9edef] pt-2 text-[13px] font-medium text-[#027eb5]">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden /> {template.button}
            </div>
          </div>
        </div>

        <div className="space-y-3 text-sm text-muted">
          <p>
            <span className="font-medium text-forest">{view.templateName}</span> ({view.templateLanguage}) · Utility. The PDF is the report itself, with the Buy FUYL Complete+ and Book a Free Consultation buttons on its last page. The
            button opens <span className="break-all font-mono text-xs text-forest">{template.buttonBase}…</span>
          </p>
          <p>
            “Create template” sends it to Meta for review with a sample PDF. Review usually takes minutes, sometimes up to 24 hours. The status updates here on its own once forwarding is on in the expert portal, or press “Sync status”.
          </p>
          {t?.rejectedReason && (
            <p className="rounded-xl bg-[#fde8e4] p-3 text-[#a3301e]">
              Meta&apos;s reason: {t.rejectedReason}. Fix what it says (or contact Meta support), then change the template name and create it again.
            </p>
          )}
          {moved && (
            <p className="rounded-xl bg-[#fdf0e3] p-3 text-[#9a5a1c]">
              This template&apos;s button opens {t!.buttonBase}, but the app now runs at {template.buttonBase}. Create a new template (with a new name) so the button opens the right address.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={create.pending}
              className={btn("primary")}
              onClick={() =>
                create.run(async () => {
                  const r = await createWhatsAppTemplateAction();
                  return r.ok ? { ok: true, text: `Sent to Meta for review (status: ${TEMPLATE_LABEL[r.status] ?? r.status}).` } : r;
                })
              }
            >
              {create.pending ? "Creating…" : "Create template"}
            </button>
            <button
              type="button"
              disabled={sync.pending}
              className={btn("secondary")}
              onClick={() =>
                sync.run(async () => {
                  const r = await syncWhatsAppTemplateAction();
                  return r.ok ? { ok: true, text: `Status: ${TEMPLATE_LABEL[r.status] ?? r.status}.` } : r;
                })
              }
            >
              {sync.pending ? "Syncing…" : "Sync status"}
            </button>
          </div>
          <Status msg={create.msg} />
          <Status msg={sync.msg} />
        </div>
      </div>
    </Card>
  );
}

// ─── Webhook and test ───────────────────────────────────────────────────────

function CopyField({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-forest">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-xl border border-line bg-cream/50 px-3 py-2 text-xs text-forest">{value}</code>
        <button
          type="button"
          className={btn("secondary", "sm")}
          onClick={() => {
            void navigator.clipboard.writeText(value).then(() => {
              setDone(true);
              setTimeout(() => setDone(false), 1500);
            });
          }}
          aria-label={`Copy ${label}`}
        >
          {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
          {done ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function UpdatesCard({ view, webhookUrl }: { view: WhatsAppView; webhookUrl: string }) {
  return (
    <Card title="Delivery and review updates">
      <div className="space-y-4">
        <p className="text-xs text-muted">
          Meta sends updates to one webhook per app, and FUYL&apos;s belongs to the expert portal. The expert portal passes on the updates for report messages (delivered, read, failed) and template reviews to this address. Don&apos;t change the webhook in Meta.
        </p>
        <CopyField label="WHATSAPP_FORWARD_URL (set in the expert portal)" value={webhookUrl} />
        <p className="text-xs text-muted">
          Updates are accepted only with Meta&apos;s signature, checked with the app secret saved above
          {view.hasAppSecret ? " (it is)." : ": it isn't saved yet."} Without this, reports still send; their status just stays “sent”.
        </p>
      </div>
    </Card>
  );
}

function TestCard({ view }: { view: WhatsAppView }) {
  const [to, setTo] = useState("");
  const test = useAction();
  const approved = view.template?.status === "APPROVED";
  return (
    <Card title="Send a test">
      <p className="mb-3 text-xs text-muted">
        Sends the template with a sample PDF to one number (works before sending is switched on). The test message&apos;s button opens a placeholder page.
        {approved ? "" : " The template must be approved first."}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="WhatsApp number" className="min-w-[12rem] flex-1">
          <input value={to} onChange={(e) => setTo(e.target.value)} inputMode="tel" placeholder="98765 43210" className={inputCls} />
        </Field>
        <button
          type="button"
          disabled={test.pending || !to.trim()}
          className={btn("primary")}
          onClick={() =>
            test.run(async () => {
              const r = await sendWhatsAppTestAction(to);
              return r.ok ? { ok: true, text: "Sent. It should arrive within a minute." } : r;
            })
          }
        >
          {test.pending ? "Sending…" : "Send test"}
        </button>
      </div>
      <div className="mt-3">
        <Status msg={test.msg} />
      </div>
    </Card>
  );
}

// ─── Guide ──────────────────────────────────────────────────────────────────

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-deep underline underline-offset-2">
    {children}
  </a>
);

function Step({ n, title, gets, children }: { n: number; title: string; gets?: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-xl border border-line/60 bg-white p-4" open={n === 1}>
      <summary className="flex cursor-pointer list-none items-center gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-forest text-xs font-semibold text-white">{n}</span>
        <span className="flex-1 font-medium text-forest">{title}</span>
        {gets && <span className="hidden text-xs text-muted sm:inline">Gives you: {gets}</span>}
      </summary>
      <div className="mt-3 space-y-2 pl-10 text-sm leading-relaxed text-ink/80 [&_li]:ml-4 [&_li]:list-disc">{children}</div>
    </details>
  );
}

function Guide({ webhookUrl }: { webhookUrl: string }) {
  return (
    <Card title="Setting it up">
      <p className="mb-4 text-sm text-muted">
        The Meta side is already set up for the expert portal: the FUYL app, the number +91 92747 87827, the token and the webhook. The assessment uses the same account, so there&apos;s nothing to create in Meta except the report template. About 15 minutes, plus Meta&apos;s review.
      </p>
      <div className="space-y-3">
        <Step n={1} title="Copy four values from the expert portal" gets="Phone number ID, Business Account ID, token, app secret">
          <ul>
            <li>
              In <A href="https://vercel.com">Vercel</A>, open the expert portal project → Settings → Environment Variables (Production).
            </li>
            <li>
              Copy <span className="font-mono text-xs">WHATSAPP_PHONE_NUMBER_ID</span> → <b>Phone number ID</b>, <span className="font-mono text-xs">WHATSAPP_BUSINESS_ACCOUNT_ID</span> →{" "}
              <b>WhatsApp Business Account ID</b>, <span className="font-mono text-xs">WHATSAPP_TOKEN</span> → <b>Access token</b> and{" "}
              <span className="font-mono text-xs">WHATSAPP_APP_SECRET</span> → <b>App secret</b>.
            </li>
            <li>
              If Vercel shows a value as hidden (a Sensitive variable), get it from whoever set up the portal or from Meta: the IDs are under WhatsApp → API Setup in the{" "}
              <A href="https://developers.facebook.com/apps">Meta app dashboard</A>, the app secret under App settings → Basic.
            </li>
          </ul>
        </Step>
        <Step n={2} title="Find the App ID" gets="App ID">
          <ul>
            <li>
              Open <A href="https://developers.facebook.com/apps">developers.facebook.com/apps</A> → the FUYL app. The App ID is at the top of the dashboard. It&apos;s needed only to create the template.
            </li>
          </ul>
        </Step>
        <Step n={3} title="Save and check the connection">
          <ul>
            <li>
              Press <b>Save details</b>, then <b>Check connection</b>. You should see “Connected: FUYL · +91 92747 87827”.
            </li>
          </ul>
        </Step>
        <Step n={4} title="Turn on update forwarding in the expert portal">
          <ul>
            <li>
              In the expert portal&apos;s Vercel environment variables, add <span className="font-mono text-xs">WHATSAPP_FORWARD_URL</span> ={" "}
              <span className="break-all font-mono text-xs">{webhookUrl}</span>, then redeploy the expert portal.
            </li>
            <li>Leave Meta&apos;s webhook settings as they are: they must keep pointing at the expert portal.</li>
          </ul>
        </Step>
        <Step n={5} title="Create the report template">
          <ul>
            <li>
              Press <b>Create template</b>. Meta reviews it, usually within minutes, sometimes up to 24 hours; the status updates here on its own (or press <b>Sync status</b>).
            </li>
            <li>
              If Meta answers that the token lacks permission, the portal&apos;s token may only allow sending. Either make a new token with both{" "}
              <span className="font-mono text-xs">whatsapp_business_messaging</span> and <span className="font-mono text-xs">whatsapp_business_management</span> (Business settings → System users → Generate
              new token; then update it in both apps), or create the template by hand in{" "}
              <A href="https://business.facebook.com/wa/manage/message-templates/">WhatsApp Manager → Message templates</A>: name and language as above, category Utility, header Document, the
              body and footer exactly as in the preview, and one “Visit website” button with a dynamic URL ending in the report address shown in the template box. Then press <b>Sync status</b>.
            </li>
          </ul>
        </Step>
        <Step n={6} title="Test, then switch on">
          <ul>
            <li>
              When the status is <b>Approved</b>, send a test to your own number and check the PDF and the button.
            </li>
            <li>
              Tick <b>Send reports on WhatsApp</b> and save. New reports then go out on WhatsApp too; Analytics → Delivery shows sent, delivered, read and failed.
            </li>
          </ul>
        </Step>
      </div>
    </Card>
  );
}
