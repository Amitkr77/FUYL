"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** A dropdown that sets one search param, keeping the others. */
export function ParamSelect({ param, label, options, allLabel }: { param: string; label: string; options: { value: string; label: string }[]; allLabel: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-[14px]">
      <span className="font-medium">{label}</span>
      <select
        className="h-10 max-w-64 rounded-xl border border-line bg-white/80 px-3 text-[14px]"
        value={sp.get(param) ?? ""}
        onChange={(e) => {
          const next = new URLSearchParams(sp);
          if (e.target.value) next.set(param, e.target.value);
          else next.delete(param);
          router.push(`${path}?${next}`);
        }}
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
