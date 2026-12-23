import Link from "next/link";
import { Logo } from "@/components/kit";
import { productUrl } from "@/server/env";

/**
 * The plain FUYL page frame visitors see (booking, booking links, feedback, help).
 * `help` is where "Need help?" points: a /help link for this booking, or false to hide it.
 */
/** "Something not right? Get help", for pages that know their booking. */
export function HelpLink({ href = "/help" }: { href?: string }) {
  return (
    <p className="mt-10 text-center text-[16px] text-muted-foreground">
      Something not right?{" "}
      <Link href={href} className="inline-flex min-h-10 items-center font-medium text-foreground underline underline-offset-4">
        Get help
      </Link>
    </p>
  );
}

/** `wide`: room for a side panel on large screens (the booking form and its summary). */
export function VisitorShell({ children, help = "/help", wide = false }: { children: React.ReactNode; help?: string | false; wide?: boolean }) {
  const width = wide ? "max-w-5xl" : "max-w-xl";
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-white/70 bg-white/45 backdrop-blur-xl">
        <div className={`mx-auto flex ${width} items-center justify-between px-5 py-4`}>
          <Link href="/book" className="inline-flex min-h-11 items-center" aria-label="FUYL">
            <Logo tagline="" inline />
          </Link>
          <a href={productUrl()} className="inline-flex min-h-11 items-center text-[17px] font-medium underline underline-offset-4">
            Shop Complete+
          </a>
        </div>
      </header>
      <main className={`mx-auto w-full ${width} flex-1 px-5 py-8`}>{children}</main>
      {help ? (
        <footer className={`mx-auto w-full ${width} px-5 pb-10 text-center text-[16px] text-muted-foreground`}>
          Something not right?{" "}
          <Link href={help} className="inline-flex min-h-10 items-center font-medium text-foreground underline underline-offset-4">
            Get help
          </Link>
        </footer>
      ) : null}
    </div>
  );
}
