import { Bell, LogOut } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/kit";
import { BottomNav, SidebarNav } from "@/components/portal/nav";
import { initials, PROFESSION_LABEL } from "@/lib/format";
import { logout } from "@/server/auth-actions";
import { getMe } from "@/server/queries";

const STATUS_LABEL = {
  draft: "Draft",
  under_review: "Under review",
  changes_requested: "Changes requested",
  active: "Active",
  paused: "Paused",
  suspended: "Suspended",
} as const;

async function UserCard() {
  const { expert } = await getMe();
  return (
    <Link href="/profile" className="flex items-center gap-3 rounded-2xl bg-white/60 p-3 ring-1 ring-white/80 transition-colors hover:bg-white/85">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-forest text-[15px] font-semibold text-white">
        {initials(expert.fullName)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold">{expert.fullName}</span>
        <span className="block truncate text-[13px] text-muted-foreground">
          {PROFESSION_LABEL[expert.profession]} · {STATUS_LABEL[expert.status]}
        </span>
      </span>
    </Link>
  );
}

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[288px_1fr]">
      <div className="hidden lg:block">
      <aside className="glass sticky top-4 m-4 flex h-[calc(100dvh-2rem)] flex-col rounded-[28px] px-4 pt-8 pb-4">
        <Link href="/dashboard" className="mb-9 px-3">
          <Logo />
        </Link>
        <Suspense fallback={<div className="h-80" />}>
          <SidebarNav />
        </Suspense>
        <div className="mt-auto space-y-2">
          <Suspense fallback={<div className="h-16 rounded-2xl bg-white/40" />}>
            <UserCard />
          </Suspense>
          <form action={logout}>
            <button type="submit" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[14px] text-muted-foreground hover:bg-white/60 hover:text-foreground">
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </form>
        </div>
      </aside>
      </div>

      <header className="glass sticky top-0 z-30 flex items-center justify-between rounded-b-[24px] border-t-0 px-5 pt-5 pb-4 lg:hidden">
        <Link href="/dashboard">
          <Logo tagline="Expert" inline />
        </Link>
        <div className="flex items-center gap-2">
          <span className="grid size-11 place-items-center rounded-full bg-white/70 ring-1 ring-white" aria-label="Notifications">
            <Bell className="size-5" aria-hidden />
          </span>
          <form action={logout}>
            <button type="submit" className="grid size-11 place-items-center rounded-full bg-white/70 ring-1 ring-white" aria-label="Sign out">
              <LogOut className="size-5" aria-hidden />
            </button>
          </form>
        </div>
      </header>

      <main className="min-w-0 px-4 pt-6 pb-28 sm:px-8 lg:px-10 lg:pt-12 lg:pb-12">
        <div className="mx-auto max-w-[1400px]">{children}</div>
      </main>
      <Suspense fallback={null}>
        <BottomNav />
      </Suspense>
    </div>
  );
}
