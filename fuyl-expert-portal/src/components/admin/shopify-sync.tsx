"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import { syncShopifyOrdersAction } from "@/server/admin-actions";

/** Pull recent Shopify orders into the portal. Orders already there are skipped, so it's safe to run again. */
export function ShopifySync({ disabled }: { disabled?: boolean }) {
  const [days, setDays] = useState(30);
  const { pending, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor="sync-days">
        How far back
      </label>
      <select id="sync-days" value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={pending} className="h-9 rounded-lg border border-line bg-white/70 px-2 text-[14px]">
        <option value={7}>Last 7 days</option>
        <option value={30}>Last 30 days</option>
        <option value={60}>Last 60 days</option>
      </select>
      <Button type="button" size="sm" disabled={pending || disabled} onClick={() => run(() => syncShopifyOrdersAction(days))}>
        <RefreshCw className={pending ? "size-4 animate-spin" : "size-4"} aria-hidden />
        {pending ? "Syncing…" : "Sync orders from Shopify"}
      </Button>
    </div>
  );
}
