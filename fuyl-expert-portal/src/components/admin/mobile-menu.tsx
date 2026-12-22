"use client";

import { Menu } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** Phone and tablet menu: the sidebar in a slide-in panel that closes when a page is chosen. */
export function AdminMobileMenu({ children, badge }: { children: ReactNode; badge: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={badge ? `Open menu, ${badge} waiting` : "Open menu"}
        className="relative grid size-11 place-items-center rounded-full bg-white/70 ring-1 ring-white"
      >
        <Menu className="size-5" aria-hidden />
        {badge ? <span className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-ember px-1 text-center text-[12px] leading-5 font-semibold text-forest tabular">{badge}</span> : null}
      </SheetTrigger>
      <SheetContent
        side="left"
        // Close once a page is chosen, so it's visible straight away.
        onClickCapture={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
        className="w-[86%] max-w-[320px] overflow-y-auto border-0 bg-white/90 px-3 pt-6 pb-4 backdrop-blur-2xl">
        <SheetTitle className="sr-only">Admin menu</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}
