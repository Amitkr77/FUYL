"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AiSettings } from "@/lib/aiSettings";
import { saveAiSettingsAction } from "@/app/admin/actions";
import { Card, Field, btn, inputCls } from "./ui";

type Provider = AiSettings["provider"];

/** Report writer: which AI provider and model write the standard assessment reports. */
export function AiSettingsForm({ initial, keys }: { initial: AiSettings; keys: Record<Provider, boolean> }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const options: { value: Provider; label: string; hint: string }[] = [
    {
      value: "openrouter",
      label: "OpenRouter",
      hint: keys.openrouter
        ? "Uses OPENROUTER_API_KEY. Only hosts that keep no data (ZDR), fastest first; cost is recorded on each report."
        : "OPENROUTER_API_KEY isn't set on the server yet — reports use the templates until it is.",
    },
    {
      value: "groq",
      label: "Groq",
      hint: keys.groq ? "Uses GROQ_API_KEY." : "GROQ_API_KEY isn't set on the server yet — reports use the templates until it is.",
    },
  ];

  return (
    <Card title="Report writer" actions={<span className="text-xs text-muted">Applies to reports written after saving.</span>}>
      <div className="space-y-6">
        <div>
          <p className="mb-1 text-xs font-medium text-forest">AI provider</p>
          <div role="radiogroup" aria-label="AI provider" className="grid gap-2 sm:grid-cols-2">
            {options.map((o) => (
              <label
                key={o.value}
                className={`flex cursor-pointer gap-3 rounded-xl border p-3 text-sm ${s.provider === o.value ? "border-forest bg-sage/40" : "border-line bg-white"}`}
              >
                <input
                  type="radio"
                  name="provider"
                  checked={s.provider === o.value}
                  onChange={() => setS({ ...s, provider: o.value })}
                  className="mt-1 accent-forest"
                />
                <span>
                  <span className="block font-medium text-forest">{o.label}</span>
                  <span className="text-xs text-muted">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="max-w-md">
          <Field
            label="Model"
            hint="Exactly as the provider lists it (the same id works on Groq and OpenRouter). Recommended: openai/gpt-oss-120b."
            error={issues.model}
          >
            <input value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })} className={inputCls} />
          </Field>
        </div>
      </div>

      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          className={btn("primary")}
          onClick={() =>
            start(async () => {
              const r = await saveAiSettingsAction(s);
              if (r.ok) {
                setIssues({});
                setMsg("Saved.");
                router.refresh();
              } else {
                setIssues(Object.fromEntries((r.issues ?? []).map((i) => [i.path, i.message])));
                setMsg(r.error);
              }
            })
          }
        >
          {pending ? "Saving…" : "Save settings"}
        </button>
        <span role="status" className="text-sm text-teal-deep">
          {msg}
        </span>
      </div>
    </Card>
  );
}
