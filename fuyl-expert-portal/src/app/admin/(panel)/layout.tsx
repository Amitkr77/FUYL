import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import Link from "next/link";
import { Suspense, cache } from "react";
import { AdminMobileMenu } from "@/components/admin/mobile-menu";
import { AdminNav } from "@/components/admin/nav";
import { Logo } from "@/components/kit";
import { requireAdmin } from "@/server/admin-session";
import { adminLogout } from "@/server/admin-auth-actions";
import { connectDB } from "@/server/db";
import { ContentModel, ExpertModel, RequestModel, SupportModel } from "@/server/models";

export const metadata: Metadata = { title: { template: "%s · FUYL admin", default: "FUYL admin" }, robots: { index: false } };

const loadSidebar = cache(async () => {
  const admin = await requireAdmin();
  await connectDB();
  const [applications, queue, content, support] = await Promise.all([
    ExpertModel.countDocuments({ status: "under_review" }),
    // Same count as the queue's Open tab: requests to confirm plus new times waiting on the visitor.
    RequestModel.countDocuments({ status: { $in: ["requested", "reassigned", "rescheduled"] } }),
    ContentModel.countDocuments({ status: { $in: ["submitted", "in_review"] } }),
    SupportModel.countDocuments({ status: "open" }),
  ]);
  return { admin, badges: { applications, queue, content, support } };
});

async function Sidebar() {
  const { admin, badges } = await loadSidebar();
  return (
    <>
      <AdminNav superAdmin={admin.role === "super_admin"} badges={badges} />
      <div className="mt-auto space-y-1 pt-6">
        <div className="rounded-2xl bg-white/60 px-3 py-2.5 ring-1 ring-white/80">
          <p className="text-[14px] font-semibold">{admin.name}</p>
          <p className="text-[13px] text-muted-foreground">{admin.role === "super_admin" ? "Super admin" : "Admin"}</p>
        </div>
        <form action={adminLogout}>
          <button type="submit" className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[14px] text-muted-foreground hover:bg-white/60 hover:text-foreground">
            <LogOut className="size-4" aria-hidden /> Sign out
          </button>
        </form>
      </div>
    </>
  );
}

async function MobileMenu() {
  const { badges } = await loadSidebar();
  const waiting = badges.applications + badges.queue + badges.content + badges.support;
  return (
    <AdminMobileMenu badge={waiting}>
      <div className="mb-5 px-3">
        <Logo tagline="Admin" />
      </div>
      <div className="flex min-h-[calc(100%-4rem)] flex-col">
        <Sidebar />
      </div>
    </AdminMobileMenu>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      <header className="glass sticky top-0 z-30 flex items-center justify-between rounded-b-[24px] border-t-0 px-5 pt-4 pb-3 lg:hidden">
        <Link href="/admin" className="inline-flex min-h-11 items-center">
          <Logo tagline="Admin" inline />
        </Link>
        <Suspense fallback={<div className="size-11" />}>
          <MobileMenu />
        </Suspense>
      </header>
      <div className="hidden p-4 pr-0 lg:block">
        <aside className="glass flex flex-col rounded-[28px] px-3 pt-7 pb-3 sticky top-4 h-[calc(100dvh-2rem)] overflow-y-auto">
          <div className="mb-6 px-3">
            <Logo tagline="Admin" />
          </div>
          <Suspense fallback={<div className="h-96" />}>
            <Sidebar />
          </Suspense>
        </aside>
      </div>
      <main className="min-w-0 px-4 py-6 sm:px-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-[1400px]">{children}</div>
      </main>
    </div>
  );
}
