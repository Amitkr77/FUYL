"use client";

import { CheckCircle2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { SupportCategory } from "@/lib/domain/types";
import { SUPPORT_CATEGORIES } from "@/lib/support";
import { cn } from "@/lib/utils";
import { submitHelpRequest } from "@/server/support-actions";

const chip = (on: boolean) =>
  cn("rounded-2xl border-2 px-4 py-3 text-left text-[16px] font-medium transition-colors", on ? "border-pine bg-mint text-forest" : "border-line bg-white/70 hover:border-sage");
const inputCls = "h-14 rounded-2xl bg-white/70 px-5 text-[17px]";

/** The customer help form. `bookingRef` ties the message to a consultation when the customer came from one of its links. */
export function HelpForm({ bookingRef, name = "", email = "", phone = "" }: { bookingRef?: string; name?: string; email?: string; phone?: string }) {
  const [category, setCategory] = useState<SupportCategory | null>(null);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState<{ ref: string; email: string; replyWithin: string } | null>(null);
  const [pending, start] = useTransition();

  if (sent) {
    return (
      <div className="glass rounded-[20px] p-7 text-center" role="status">
        <CheckCircle2 className="mx-auto size-14 text-pine" aria-hidden />
        <h2 className="mt-4 text-[26px] font-semibold">Message sent</h2>
        <p className="mt-2 text-[17px] text-muted-foreground">
          Your reference is <strong className="text-foreground">{sent.ref}</strong>. We&apos;ve emailed a copy to {sent.email} and will reply within {sent.replyWithin}.
        </p>
      </div>
    );
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!category) return void toast.error("Choose what the problem is about.");
        const fd = new FormData(e.currentTarget);
        fd.set("category", category);
        start(async () => {
          const r = await submitHelpRequest(fd);
          if (r.ok) setSent(r);
          else toast.error(r.error);
        });
      }}
    >
      <input type="hidden" name="ref" value={bookingRef ?? ""} />
      {/* Honeypot: hidden from people and screen readers. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <fieldset>
        <legend className="mb-3 text-[17px] font-semibold">What&apos;s the problem?</legend>
        <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="What's the problem?">
          {SUPPORT_CATEGORIES.map((c) => (
            <button key={c.value} type="button" role="radio" aria-checked={category === c.value} onClick={() => setCategory(c.value)} className={chip(category === c.value)}>
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="h-message" className="text-[17px]">What happened?</Label>
        <Textarea
          id="h-message"
          name="message"
          required
          minLength={10}
          maxLength={2000}
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="For example: the video link said the meeting hadn't started."
          className="rounded-2xl bg-white/70 p-5 text-[17px]"
        />
        <p className="text-right text-sm text-muted-foreground tabular">{message.length}/2000</p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="h-name" className="text-[17px]">Your name</Label>
          <Input id="h-name" name="name" autoComplete="name" required maxLength={80} defaultValue={name} className={inputCls} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="h-email" className="text-[17px]">Email for our reply</Label>
          <Input id="h-email" name="email" type="email" autoComplete="email" required maxLength={120} defaultValue={email} className={inputCls} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="h-phone" className="text-[17px]">
            Phone <span className="font-normal text-muted-foreground">(optional, if a call is easier)</span>
          </Label>
          <Input id="h-phone" name="phone" type="tel" autoComplete="tel" maxLength={20} defaultValue={phone} placeholder="98765 43210" className={inputCls} />
        </div>
      </div>

      <Button type="submit" size="xl" disabled={pending} className="h-14 w-full rounded-2xl text-[18px]">
        {pending ? "Sending…" : "Send message"}
      </Button>
    </form>
  );
}
