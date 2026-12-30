"use client";

import { BarChart3, Calculator, CalendarCheck, CirclePlay, ClipboardList, FileCheck2, FileSignature, FileText, Gauge, History, LifeBuoy, Mail, Receipt, Send, Settings, ShoppingBag, Star, TicketPercent, UserCheck, Users, UsersRound, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/admin", label: "Overview", icon: Gauge, exact: true },
  { href: "/admin/applications", label: "Applications", icon: UserCheck, badge: "applications" },
  { href: "/admin/experts", label: "Experts", icon: Users },
  { href: "/admin/queue", label: "Consultation queue", icon: CalendarCheck, badge: "queue" },
  { href: "/admin/consultations", label: "Consultation records", icon: ClipboardList },
  { href: "/admin/feedback", label: "Feedback", icon: Star },
  { href: "/admin/support", label: "Support", icon: LifeBuoy, badge: "support" },
  { href: "/admin/content", label: "Content review", icon: FileCheck2, badge: "content" },
  { href: "/admin/how-it-works", label: "How it works", icon: CirclePlay },
  { href: "/admin/orders", label: "Orders and attribution", icon: ShoppingBag },
  { href: "/admin/coupons", label: "Coupon usage", icon: TicketPercent },
  { href: "/admin/payouts", label: "Payouts", icon: Wallet },
  { href: "/admin/plans", label: "Commission plans", icon: Receipt },
  { href: "/admin/score-matrix", label: "Score matrix", icon: Calculator },
  { href: "/admin/agreements", label: "Agreements", icon: FileSignature },
  { href: "/admin/templates", label: "Templates", icon: FileText },
  { href: "/admin/messages", label: "Messages", icon: Mail },
  { href: "/admin/broadcasts", label: "Bulk WhatsApp", icon: Send, superOnly: true },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
  { href: "/admin/audit", label: "Audit log", icon: History },
  { href: "/admin/team", label: "Team", icon: UsersRound, superOnly: true },
  { href: "/admin/settings", label: "Settings", icon: Settings, superOnly: true },
] as const;

export function AdminNav({ superAdmin, badges }: { superAdmin: boolean; badges: Record<string, number> }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="flex flex-col gap-0.5">
      {NAV.filter((n) => !("superOnly" in n) || superAdmin).map((n) => {
        const active = "exact" in n ? path === n.href : path === n.href || path.startsWith(`${n.href}/`);
        const count = "badge" in n ? badges[n.badge] : 0;
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2 text-[14.5px] transition-colors",
              active ? "bg-forest font-medium text-white shadow-[0_8px_20px_-10px_rgb(19_41_31/0.6)]" : "text-foreground/75 hover:bg-white/60 hover:text-foreground",
            )}
          >
            <n.icon className="size-4 shrink-0" aria-hidden />
            <span className="flex-1">{n.label}</span>
            {count ? <span className="min-w-6 rounded-full bg-ember px-1.5 text-center text-[12px] font-semibold text-forest tabular">{count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
