"use client";

import { QRCodeCanvas } from "qrcode.react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useActionState, useRef, useState } from "react";
import { toast } from "sonner";
import { CopyButton, WhatsAppShareButton } from "@/components/share";
import { shortLink } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { sendRecommendation, type ActionResult } from "@/server/actions";

const selectCls = "w-full [&_select]:h-14 [&_select]:rounded-xl [&_select]:bg-white [&_select]:pl-5 [&_select]:text-[17px]";

export function EarningsFilters({ month, months, source }: { month: string; months: { value: string; label: string }[]; source: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  return (
    <div className="grid w-full grid-cols-2 gap-3 *:min-w-0 sm:w-auto">
      <div className="space-y-1.5">
        <Label htmlFor="period" className="text-[15px] font-normal text-muted-foreground">Period</Label>
        <NativeSelect id="period" className={`${selectCls} sm:w-48 xl:w-60`} value={month} onChange={(e) => set("period", e.target.value)}>
          {months.map((m) => (
            <NativeSelectOption key={m.value} value={m.value}>{m.label}</NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="source" className="text-[15px] font-normal text-muted-foreground">Source</Label>
        <NativeSelect id="source" className={`${selectCls} sm:w-48 xl:w-60`} value={source} onChange={(e) => set("source", e.target.value)}>
          <NativeSelectOption value="all">All sources</NativeSelectOption>
          <NativeSelectOption value="own">Your clients</NativeSelectOption>
          <NativeSelectOption value="fuyl">FUYL leads</NativeSelectOption>
        </NativeSelect>
      </div>
    </div>
  );
}

export function ShareCard({ code, slug, url }: { code: string; slug: string; url: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const download = () => {
    const canvas = wrap.current?.querySelector("canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `fuyl-${slug}-qr.png`;
    a.click();
  };
  return (
    <>
      <div className="flex items-center gap-5">
        <div ref={wrap} className="grid size-28 shrink-0 place-items-center rounded-2xl bg-muted p-3">
          <QRCodeCanvas value={url} size={512} fgColor="#13291f" bgColor="#f1ece4" marginSize={1} style={{ width: "100%", height: "100%" }} aria-label={`QR code for ${url}`} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[26px] font-semibold tracking-[0.12em] sm:text-[30px]">{code}</p>
          <p className="truncate text-[16px] text-muted-foreground">{shortLink(url)}</p>
          <button type="button" onClick={download} className="mt-1 inline-flex min-h-10 items-center text-[16px] font-semibold underline underline-offset-4 hover:text-pine">
            Download QR for your clinic
          </button>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-3">
        <WhatsAppShareButton code={code} url={url} className="h-14 rounded-xl text-[16px]">WhatsApp</WhatsAppShareButton>
        <CopyButton
          text={url}
          label="Link"
          className="h-14 rounded-xl border border-forest/25 text-[16px]"
          onClickCapture={() => toast.message("Paste the link in your Instagram story with the link sticker.")}
        >
          Instagram
        </CopyButton>
        <CopyButton text={url} label="Link" className="h-14 rounded-xl border border-forest/25 text-[16px]">Copy link</CopyButton>
      </div>
    </>
  );
}

export interface LeadOption {
  id: string;
  name: string;
  label: string;
}

export function RecommendForm({ products, leads = [], initialLeadId }: { products: string[]; leads?: LeadOption[]; initialLeadId?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [leadId, setLeadId] = useState(initialLeadId && leads.some((l) => l.id === initialLeadId) ? initialLeadId : "");
  const [name, setName] = useState(() => leads.find((l) => l.id === initialLeadId)?.name ?? "");
  const [consent, setConsent] = useState(false);
  // Controlled, because React resets uncontrolled fields after every form action, failed ones too.
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [product, setProduct] = useState(products[0]);
  const [, action, pending] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    const r = await sendRecommendation(prev, fd);
    if (r.ok) {
      toast.success(r.message ?? "Sent");
      setLeadId("");
      setName("");
      setPhone("");
      setNote("");
      setConsent(false);
    } else {
      toast.error(r.error);
    }
    return r;
  }, null);

  const inputCls = "h-14 rounded-xl bg-white/70 px-5 text-[17px]";

  return (
    <form ref={form} action={action} className="space-y-5">
      {leads.length ? (
        <div className="space-y-2">
          <Label htmlFor="lead" className="text-[16px]">Pick a past consultation (optional)</Label>
          <NativeSelect
            id="lead"
            className={selectCls}
            value={leadId}
            onChange={(e) => {
              setLeadId(e.target.value);
              setName(leads.find((l) => l.id === e.target.value)?.name ?? "");
            }}
          >
            <NativeSelectOption value="">A new or existing client</NativeSelectOption>
            {leads.map((l) => (
              <NativeSelectOption key={l.id} value={l.id}>{l.label}</NativeSelectOption>
            ))}
          </NativeSelect>
          <input type="hidden" name="leadId" value={leadId} />
        </div>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="clientName" className="text-[16px]">Client name</Label>
        <Input id="clientName" name="clientName" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sunita Sharma" className={inputCls} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="phone" className="text-[16px]">WhatsApp number</Label>
        {leadId ? (
          <p className="rounded-xl bg-muted px-5 py-4 text-muted-foreground">We&apos;ll use the number they booked with.</p>
        ) : (
          <Input id="phone" name="phone" type="tel" inputMode="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91" autoComplete="off" className={inputCls} />
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="product" className="text-[16px]">Product</Label>
        <NativeSelect id="product" name="product" className={selectCls} value={product} onChange={(e) => setProduct(e.target.value)}>
          {products.map((p) => (
            <NativeSelectOption key={p} value={p}>{p}</NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-2">
        <Label htmlFor="note" className="text-[16px]">Note (optional)</Label>
        <Input id="note" name="note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="One sachet every morning with water" className={inputCls} />
      </div>
      <label className="flex items-start gap-3 text-[15px] text-muted-foreground">
        <Checkbox className="mt-0.5 size-5" checked={consent} onCheckedChange={(v) => setConsent(Boolean(v))} />
        <input type="hidden" name="consent" value={consent ? "on" : ""} />
        My client agreed to receive this message from FUYL.
      </label>
      <Button type="submit" size="xl" disabled={pending} className="h-14 w-full rounded-xl bg-ember text-[17px] text-forest hover:bg-ember/90">
        {pending ? "Sending…" : "Send on WhatsApp"}
      </Button>
    </form>
  );
}
