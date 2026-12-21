import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/nav";
import { Logo } from "@/components/kit";
import { requireAdmin } from "@/server/admin-session";
import { adminLogout } from "@/server/admin-auth-actions";
import { connectDB } from "@/server/db";
import { ContentModel, ExpertModel, RequestModel, SupportModel } from "@/server/models";

export const metadata: Metadata = { title: { template: "%s · FUYL admin", default: "FUYL admin" }, robots: { index: false } };

async function Sidebar() {
  const admin = await requireAdmin();
  await connectDB();
  const [applications, queue, content, support] = await Promise.all([
    ExpertModel.countDocuments({ status: "under_review" }),
    // Same count as the queue's Open tab: requests to confirm plus new times waiting on the visitor.
    RequestModel.countDocuments({ status: { $in: ["requested", "reassigned", "rescheduled"] } }),
    ContentModel.countDocuments({ status: { $in: ["submitted", "in_review"] } }),
    SupportModel.countDocuments({ status: "open" }),
  ]);
  return (
    <>
      <AdminNav superAdmin={admin.role === "super_admin"} badges={{ applications, queue, content, support }} />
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

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      <div className="p-3 lg:p-4 lg:pr-0">
        <aside className="glass flex flex-col rounded-[28px] px-3 pt-7 pb-3 lg:sticky lg:top-4 lg:h-[calc(100dvh-2rem)] lg:overflow-y-auto">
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
