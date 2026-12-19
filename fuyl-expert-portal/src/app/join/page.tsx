import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo, PageSkeleton } from "@/components/kit";
import { JoinWizard } from "@/components/join/wizard";
import { getSignup } from "@/server/queries";
import { logout } from "@/server/auth-actions";

export const metadata: Metadata = { title: "Create your expert profile" };

async function Wizard() {
  const data = await getSignup();
  if (data.expert.status === "active" || data.expert.status === "paused") redirect("/dashboard");
  return <JoinWizard data={data} />;
}

export default function JoinPage() {
  return (
    <div className="min-h-dvh">
      <header className="glass sticky top-0 z-30 rounded-b-[24px] border-t-0">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-10">
          <Logo tagline="Expert partner programme" inline />
          <form action={logout}>
            <button type="submit" className="rounded-lg px-3 py-2 text-[15px] font-medium text-muted-foreground hover:bg-white/60 hover:text-foreground">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-5 py-10 sm:px-10">
        <h1 className="text-[32px] font-semibold tracking-tight sm:text-[40px]">Create your expert profile</h1>
        <p className="mt-2 text-[17px] text-muted-foreground">
          Every FUYL expert starts here. Your profession decides what we verify and how your profile appears. Your progress is saved as you go.
        </p>
        <Suspense fallback={<PageSkeleton />}>
          <Wizard />
        </Suspense>
      </main>
    </div>
  );
}
