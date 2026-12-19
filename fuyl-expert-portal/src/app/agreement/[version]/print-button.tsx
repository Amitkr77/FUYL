"use client";

import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-[15px] font-medium hover:bg-white/20">
      <Printer className="size-4" aria-hidden /> Print or save as PDF
    </button>
  );
}
