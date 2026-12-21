import Link from "next/link";
import { env } from "@/server/env";

/**
 * The plain FUYL page frame visitors see (booking, booking links, feedback, help).
 * `help` is where "Need help?" points: a /help link for this booking, or false to hide it.
 */
/** "Something not right? Get help", for pages that know their booking. */
export function HelpLink({ href = "/help" }: { href?: string }) {
  return (
    <p className="mt-10 text-center text-[16px] text-muted-foreground">
      Something not right?{" "}
      <Link href={href} className="font-medium text-foreground underline underline-offset-4">
        Get help
      </Link>
    </p>
  );
}

export function VisitorShell({ children, help = "/help" }: { children: React.ReactNode; help?: string | false }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-white/70 bg-white/45 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-center justify-between px-5 py-6">
          <Link href="/book" className="text-[30px] leading-none font-semibold tracking-[0.18em]">
            FUYL
          </Link>
          <a href={env().STORE_URL} className="text-[17px] font-medium underline underline-offset-4">
            Shop Complete+
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-5 py-8">{children}</main>
      {help ? (
        <footer className="mx-auto w-full max-w-xl px-5 pb-10 text-center text-[16px] text-muted-foreground">
          Something not right?{" "}
          <Link href={help} className="font-medium text-foreground underline underline-offset-4">
            Get help
          </Link>
        </footer>
      ) : null}
    </div>
  );
}
