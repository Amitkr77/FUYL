import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { Logo, PageSkeleton } from "@/components/kit";
import { ProfessionTable } from "@/components/join/profile-step";
import { JoinWizard } from "@/components/join/wizard";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getSignup } from "@/server/queries";
import { logout } from "@/server/auth-actions";
import { currentExpert } from "@/server/session";

export const metadata: Metadata = { title: "Become a FUYL expert" };

const STEPS = ["Verify your mobile number", "Profile", "Documents", "Agreement", "Payout details"];

/** Signed out: the mobile number step. New numbers come back here signed in; numbers already registered continue where they left off. */
function Start() {
  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="glass h-fit rounded-[20px] p-6 sm:p-8">
        <h2 className="text-[21px] font-semibold">Start with your mobile number</h2>
        <p className="mt-2 mb-6 text-[16px] text-muted-foreground">
          We verify it with a code on WhatsApp, then you fill in your profile. Already started? The same number picks up where you left off.
        </p>
        <LoginForm />
        <ol className="mt-8 space-y-2 border-t border-line pt-6 text-[15px] text-muted-foreground">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/70 text-[13px] font-semibold text-foreground ring-1 ring-line">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </section>
      <ProfessionTable />
    </div>
  );
}

function AlreadyExpert({ name }: { name: string }) {
  return (
    <section className="glass mt-8 max-w-xl rounded-[20px] p-6 sm:p-8">
      <h2 className="text-[21px] font-semibold">You&apos;re already a FUYL expert</h2>
      <p className="mt-2 text-[16px] text-muted-foreground">
        You&apos;re signed in as {name}, whose profile is approved. To register someone else, sign out and start again with their mobile number.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/dashboard" className={cn(buttonVariants({ size: "lg" }), "h-12 rounded-xl px-6")}>
          Go to your dashboard
        </Link>
        <form action={logout}>
          <Button type="submit" variant="outline" size="lg" className="h-12 rounded-xl px-6">
            Sign out
          </Button>
        </form>
      </div>
    </section>
  );
}

async function Content() {
  const me = await currentExpert();
  if (!me) return <Start />;
  if (me.status === "active" || me.status === "paused") return <AlreadyExpert name={me.fullName || "this account"} />;
  const data = await getSignup();
  return <JoinWizard data={data} />;
}

async function SignOut() {
  if (!(await currentExpert())) {
    return (
      <Link href="/login" className="rounded-lg px-3 py-2 text-[15px] font-medium text-muted-foreground hover:bg-white/60 hover:text-foreground">
        Already an expert? Sign in
      </Link>
    );
  }
  return (
    <form action={logout}>
      <button type="submit" className="rounded-lg px-3 py-2 text-[15px] font-medium text-muted-foreground hover:bg-white/60 hover:text-foreground">
        Sign out
      </button>
    </form>
  );
}

export default function JoinPage() {
  return (
    <div className="min-h-dvh">
      <header className="glass sticky top-0 z-30 rounded-b-[24px] border-t-0">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-10">
          <Logo tagline="Expert partner programme" inline />
          <Suspense fallback={null}>
            <SignOut />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-5 py-10 sm:px-10">
        <h1 className="text-[32px] font-semibold tracking-tight sm:text-[40px]">Become a FUYL expert</h1>
        <p className="mt-2 text-[17px] text-muted-foreground">
          Every FUYL expert starts here. Your profession decides what we verify and how your profile appears. Your progress is saved as you go.
        </p>
        <Suspense fallback={<PageSkeleton />}>
          <Content />
        </Suspense>
      </main>
    </div>
  );
}
