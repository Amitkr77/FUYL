"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

/** Pill tabs that set one search param, keeping the others. */
export function ParamTabs({ param, options, fallback }: { param: string; options: { value: string; label: string; count?: number }[]; fallback: string }) {
  const path = usePathname();
  const sp = useSearchParams();
  const current = sp.get(param) ?? fallback;
  return (
    <div className="mb-5 flex flex-wrap gap-2" role="tablist">
      {options.map((o) => {
        const next = new URLSearchParams(sp);
        next.set(param, o.value);
        next.delete("page");
        const on = current === o.value;
        return (
          <Link
            key={o.value}
            role="tab"
            aria-selected={on}
            href={`${path}?${next}`}
            className={cn("rounded-full border px-4 py-2 text-[14px] font-medium", on ? "border-forest bg-forest text-white" : "border-line bg-white/70 hover:border-sage")}
          >
            {o.label}
            {o.count !== undefined ? <span className={cn("ml-2 tabular", on ? "text-ember" : "text-muted-foreground")}>{o.count}</span> : null}
          </Link>
        );
      })}
    </div>
  );
}
