"use client";

import { CalendarDays, CirclePlay, FileVideo, Home, Plus, TrendingUp, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export const NAV = [
  { href: "/dashboard", label: "Dashboard", short: "Home", icon: Home },
  { href: "/consultations", label: "Consultations and availability", short: "Calls", icon: CalendarDays },
  { href: "/earnings", label: "Earnings and codes", short: "Earnings", icon: TrendingUp },
  { href: "/recommend", label: "Recommend to a customer", short: "Refer", icon: Plus },
  { href: "/content", label: "My content", short: "Content", icon: FileVideo },
  { href: "/profile", label: "Profile and agreement", short: "Profile", icon: User },
  { href: "/join/how-it-works", label: "How it works", short: "Help", icon: CirclePlay },
] as const;

function useActive() {
  const path = usePathname();
  return (href: string) => path === href || path.startsWith(`${href}/`);
}

export function SidebarNav() {
  const isActive = useActive();
  return (
    <nav aria-label="Portal" className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-2xl px-3.5 py-3 text-[15px] leading-snug transition-colors",
              active ? "bg-forest font-medium text-white shadow-[0_8px_20px_-10px_rgb(19_41_31/0.6)]" : "text-foreground/75 hover:bg-white/60 hover:text-foreground",
            )}
          >
            <item.icon className="size-[18px] shrink-0" strokeWidth={active ? 2 : 1.7} aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Every page, so nothing is out of reach on a phone (the header has no menu). */
const MOBILE = [NAV[0], NAV[1], NAV[2], NAV[3], NAV[4], NAV[5]];

export function BottomNav() {
  const isActive = useActive();
  return (
    <nav
      aria-label="Portal"
      className="glass fixed inset-x-3 bottom-3 z-40 rounded-[24px] bg-white/85! pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="grid grid-cols-6">
        {MOBILE.map(({ href, short, icon: Icon }) => {
          const active = isActive(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 py-2.5 text-[12px] font-medium",
                  active ? "text-forest" : "text-muted-foreground",
                )}
              >
                <Icon className="size-[22px]" strokeWidth={active ? 2.2 : 1.6} aria-hidden />
                {short}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
