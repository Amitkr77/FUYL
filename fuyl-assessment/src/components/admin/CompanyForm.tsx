"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveCompanyAction } from "@/app/admin/std-actions";
import { btn, inputCls } from "./ui";

/** Register a company code (the code goes in the quiz link: /assessment?c=CODE). */
export function CompanyForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveCompanyAction({ code, name, contactEmail: email });
          if (r.ok) {
            setMsg({ ok: true, text: `Saved. Quiz link: /assessment?c=${code.trim().toUpperCase()}` });
            setCode("");
            setName("");
            setEmail("");
            router.refresh();
          } else setMsg({ ok: false, text: r.error });
        });
      }}
    >
      <label className="text-xs text-muted">
        Code
        <input className={`${inputCls} mt-1 uppercase`} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ACME" maxLength={24} />
      </label>
      <label className="text-xs text-muted">
        Company name
        <input className={`${inputCls} mt-1`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </label>
      <label className="text-xs text-muted">
        HR contact email (optional)
        <input className={`${inputCls} mt-1`} value={email} onChange={(e) => setEmail(e.target.value)} type="email" maxLength={200} />
      </label>
      <button className={btn("primary")} disabled={pending}>
        {pending ? "Saving…" : "Save company"}
      </button>
      {msg && <p className={`text-xs sm:col-span-4 ${msg.ok ? "text-teal-deep" : "text-[#a3301e]"}`}>{msg.text}</p>}
    </form>
  );
}
