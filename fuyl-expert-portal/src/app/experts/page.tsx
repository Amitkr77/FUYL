import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, LogIn, UserRoundPlus, type LucideIcon } from "lucide-react";
import { VisitorShell } from "@/components/visitor/shell";
import { cn } from "@/lib/utils";

// For experts only: customers arriving at the bare address go to the booking form instead (src/proxy.ts).
export const metadata: Metadata = { title: "FUYL experts", robots: { index: false, follow: false } };

const PATHS: { href: string; title: string; body: string; cta: string; icon: LucideIcon; primary?: boolean }[] = [
  {
    href: "/join",
    title: "Become a FUYL expert",
    body: "For health and fitness professionals. Take Free Consultations and earn on every order your customers place.",
    cta: "Apply",
    icon: UserRoundPlus,
    primary: true,
  },
  {
    href: "/login",
    title: "Expert sign in",
    body: "See your consultations, your code and link, what you've earned and your payouts.",
    cta: "Sign in",
    icon: LogIn,
  },
];

export default function ExpertsHome() {
  return (
    <VisitorShell help="/help" wide>
      <section className="pt-6 pb-10 sm:pt-12 sm:pb-14">
        <h1 className="max-w-3xl text-[38px] leading-[1.08] font-semibold tracking-[-0.03em] text-forest sm:text-[56px]">The FUYL expert partner programme.</h1>
        <p className="mt-5 max-w-2xl text-[18px] leading-relaxed text-muted-foreground sm:text-[20px]">
          Help people eat and live better, take Free Consultations FUYL sends you, and earn on the orders your customers place.
        </p>
      </section>
      <ul className="grid max-w-4xl gap-4 md:grid-cols-2 md:gap-5">
        {PATHS.map((p) => (
          <li key={p.href} className="flex">
            <Link
              href={p.href}
              className={cn(
                "group flex w-full flex-col rounded-[24px] p-7 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0",
                p.primary ? "glass-dark text-white" : "glass hover:shadow-lg",
              )}
            >
              <span className={cn("grid size-12 place-items-center rounded-2xl", p.primary ? "bg-white/12 text-white" : "bg-mint text-mint-ink")}>
                <p.icon className="size-6" aria-hidden />
              </span>
              <span className="mt-6 block text-[22px] leading-snug font-semibold">{p.title}</span>
              <span className={cn("mt-2 block flex-1 text-[16px] leading-relaxed", p.primary ? "text-white/75" : "text-muted-foreground")}>{p.body}</span>
              <span
                className={cn(
                  "mt-7 inline-flex h-12 items-center justify-between rounded-full px-5 text-[16px] font-semibold",
                  p.primary ? "bg-white text-forest" : "bg-forest/[0.06] text-forest group-hover:bg-forest group-hover:text-white",
                )}
              >
                {p.cta}
                <ArrowRight className="size-5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </VisitorShell>
  );
}
