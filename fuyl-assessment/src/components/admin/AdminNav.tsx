"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Activity, Building2, ClipboardList, LayoutDashboard, MessageCircle, MessagesSquare, Users, UserRound } from "lucide-react";

const SECTIONS = [
  { title: "", items: [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true }] },
  {
    title: "Assessment",
    items: [
      { href: "/admin/standard", label: "Analytics", icon: ClipboardList, adminOnly: true, exact: true },
      { href: "/admin/standard/contacts", label: "Contacts", icon: UserRound, adminOnly: true },
      { href: "/admin/standard/companies", label: "Companies", icon: Building2, adminOnly: true },
      { href: "/admin/ai", label: "AI settings", icon: MessagesSquare, adminOnly: true },
      { href: "/admin/whatsapp", label: "WhatsApp", icon: MessageCircle, adminOnly: true },
    ],
  },
  {
    title: "Team",
    items: [
      { href: "/admin/activity", label: "Activity log", icon: Activity },
      { href: "/admin/users", label: "Users", icon: Users, adminOnly: true },
    ],
  },
];

export function AdminNav({ role }: { role: "admin" | "reviewer" }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="space-y-6">
      {SECTIONS.map((s) => (
        <div key={s.title || "main"}>
          {s.title && <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted/70">{s.title}</p>}
          <ul className="space-y-0.5">
            {s.items
              .filter((i) => !("adminOnly" in i && i.adminOnly) || role === "admin")
              .map(({ href, label, icon: Icon, ...rest }) => {
                const active = "exact" in rest && rest.exact ? pathname === href : pathname.startsWith(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={clsx(
                        "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors",
                        active ? "bg-forest text-white" : "text-forest hover:bg-white",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden />
                      <span className="flex-1">{label}</span>
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
