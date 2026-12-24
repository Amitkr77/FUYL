"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestAdminOtp, verifyAdminLogin } from "@/server/admin-auth-actions";
import { requestLoginOtp, verifyLogin } from "@/server/auth-actions";

const inputCls = "h-14 rounded-xl bg-white/70 px-4 text-[18px]";

/** Mobile number → WhatsApp OTP. `admin` signs in to the FUYL admin panel instead of the expert portal. */
export function LoginForm({ next, admin = false }: { next?: string; admin?: boolean }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, startSend] = useTransition();
  const [verifying, startVerify] = useTransition();

  const send = () =>
    startSend(async () => {
      const r = admin ? await requestAdminOtp(phone) : await requestLoginOtp(phone);
      if (!r.ok) return void toast.error(r.error);
      setSentTo(phone);
      setCode("");
      toast.success(r.devCode ? `${(r.message ?? "Code sent").replace(/\.$/, "")}. Dev code: ${r.devCode}` : r.message, { duration: r.devCode ? 20_000 : 4000 });
    });

  const verify = () =>
    startVerify(async () => {
      // On success the action redirects; it only returns on failure.
      const r = admin ? await verifyAdminLogin(sentTo ?? phone, code) : await verifyLogin(sentTo ?? phone, code, next);
      if (r && !r.ok) toast.error(r.error);
    });

  if (!sentTo) {
    return (
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="phone" className="text-[16px]">Mobile number</Label>
          <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" autoFocus required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" className={inputCls} />
          <p className="text-sm text-muted-foreground">We&apos;ll send a 6-digit code on WhatsApp.{admin ? null : " New here? The same step creates your expert account."}</p>
        </div>
        <Button type="submit" size="xl" disabled={sending} className="h-14 w-full rounded-xl text-[17px]">
          {sending ? "Sending…" : "Send code"}
        </Button>
      </form>
    );
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        verify();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="code" className="text-[16px]">Enter the code sent to {sentTo}</Label>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          placeholder="••••••"
          className={`${inputCls} text-center text-[24px] tracking-[0.5em]`}
        />
      </div>
      <Button type="submit" size="xl" disabled={verifying || code.length !== 6} className="h-14 w-full rounded-xl text-[17px]">
        {verifying ? "Checking…" : "Sign in"}
      </Button>
      <div className="flex justify-between text-[15px]">
        <button type="button" className="underline underline-offset-4" onClick={() => setSentTo(null)}>
          Change number
        </button>
        <button type="button" className="underline underline-offset-4 disabled:opacity-50" disabled={sending} onClick={send}>
          Resend code
        </button>
      </div>
    </form>
  );
}
