import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { Logo, Skeleton } from "@/components/kit";
import { currentExpert, homeFor } from "@/server/session";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <aside className="glass-dark m-4 hidden flex-col justify-between rounded-[32px] p-12 text-white lg:flex">
        <Logo tagline="Expert partner programme" />
        <div>
          <p className="max-w-md text-[34px] leading-tight font-semibold tracking-[-0.025em]">Take Free Consultations, share your code and see what you earn every day.</p>
          <p className="mt-4 max-w-md text-white/75">For nutritionists, dietitians, doctors, trainers, yoga instructors and coaches.</p>
        </div>
        <p className="text-sm text-white/60">Your number is used only to sign you in and to send FUYL messages you agree to.</p>
      </aside>
      <main className="flex flex-col">
        <div className="px-6 py-5 lg:hidden">
          <Logo tagline="Expert" inline />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
          <div className="glass rounded-[28px] p-7 sm:p-9">
          <h1 className="text-[28px] font-semibold tracking-[-0.025em]">Sign in or join</h1>
          <p className="mt-2 mb-8 text-[17px] text-muted-foreground">Use your mobile number. No password needed.</p>
          <Suspense fallback={<Skeleton className="h-48" />}>
            <Gate searchParams={searchParams} />
          </Suspense>
          </div>
        </div>
      </main>
    </div>
  );
}

async function Gate({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const me = await currentExpert();
  if (me && me.status !== "suspended") redirect(homeFor(me));
  return (
    <>
      {sp.suspended ? (
        <p className="mb-6 rounded-xl bg-rose p-4 text-rose-ink">This account is suspended. Please contact FUYL if you think this is a mistake.</p>
      ) : null}
      <LoginForm next={typeof sp.next === "string" ? sp.next : undefined} />
    </>
  );
}
