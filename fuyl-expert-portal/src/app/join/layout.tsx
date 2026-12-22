import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/kit";
import { logout } from "@/server/auth-actions";
import { currentExpert } from "@/server/session";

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

export default function JoinLayout({ children }: { children: React.ReactNode }) {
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
      <main className="mx-auto max-w-[1280px] px-5 py-10 sm:px-10">{children}</main>
    </div>
  );
}
