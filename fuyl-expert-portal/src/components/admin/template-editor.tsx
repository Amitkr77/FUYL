"use client";

import { Button } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import type { MessageTemplate } from "@/lib/domain/types";
import { variablesOf } from "@/lib/templates";
import { resetTemplate, retryMessages, saveTemplate, testTemplate } from "@/server/admin-actions";
import { ActButton } from "./ui";

const field = "w-full rounded-xl border border-line bg-white/70 px-3 text-[15px]";

export function TemplateEditor({ t, defaults, customised }: { t: MessageTemplate; defaults: { body: string; subject?: string }; customised: boolean }) {
  const { pending, run } = useAction();
  const vars = variablesOf(`${defaults.subject ?? ""} ${defaults.body}`);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => saveTemplate(t.id, fd));
      }}
    >
      {t.channel === "whatsapp" ? (
        <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
          <label className="text-[14px]">
            <span className="mb-1 block text-muted-foreground">Approved template name at Meta</span>
            <input name="providerName" defaultValue={t.providerName} className={`${field} h-10 font-mono text-[14px]`} />
          </label>
          <label className="text-[14px]">
            <span className="mb-1 block text-muted-foreground">Language</span>
            <input name="language" defaultValue={t.language ?? "en"} className={`${field} h-10`} />
          </label>
        </div>
      ) : (
        <label className="block text-[14px]">
          <span className="mb-1 block text-muted-foreground">Subject</span>
          <input name="subject" defaultValue={t.subject} className={`${field} h-10`} />
        </label>
      )}
      <label className="block text-[14px]">
        <span className="mb-1 block text-muted-foreground">{t.channel === "whatsapp" ? "Text (must match the approved template; used for the log and preview)" : "Body"}</span>
        <textarea name="body" rows={t.channel === "email" ? 8 : 4} defaultValue={t.body} className={`${field} py-2`} />
      </label>
      {t.channel === "whatsapp" ? (
        <label className="block text-[14px]">
          <span className="mb-1 block text-muted-foreground">Parameters in template order ({"{{1}}"}, {"{{2}}"}…), comma-separated</span>
          <input name="params" defaultValue={t.params.join(", ")} className={`${field} h-10 font-mono text-[14px]`} />
        </label>
      ) : null}
      <p className="text-[13px] text-muted-foreground">Variables: {vars.map((v) => `{{${v}}}`).join(" ") || "none"}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          Save
        </Button>
        <ActButton action={() => testTemplate(t.id)}>Send me a test</ActButton>
        {customised ? (
          <ActButton action={() => resetTemplate(t.id)} confirm="Go back to the default text?" variant="ghost">
            Reset to default
          </ActButton>
        ) : null}
      </div>
    </form>
  );
}

export function RetryFailed() {
  return <ActButton action={retryMessages}>Retry failed messages</ActButton>;
}
