import Link from "next/link";
import { VisitorShell } from "@/components/visitor/shell";

const PATHS = [
  {
    href: "/book",
    title: "Book a free consultation",
    body: "A free 20-minute call with a nutritionist, dietitian or doctor, in your language. Pick a time and we'll match you with an expert.",
    cta: "Pick a time",
  },
  {
    href: "/join",
    title: "Become a FUYL expert",
    body: "For nutritionists, dietitians, doctors, trainers, yoga instructors and coaches. Take consultation leads and earn on the orders you refer.",
    cta: "Apply",
  },
  {
    href: "/login",
    title: "Expert sign in",
    body: "See your consultations, codes, earnings and payouts.",
    cta: "Sign in",
  },
];

export default function Home() {
  return (
    <VisitorShell help="/help">
      <h1 className="text-[34px] leading-[1.15] font-semibold tracking-[-0.025em] sm:text-[40px]">FUYL experts</h1>
      <p className="mt-3 text-[18px] text-muted-foreground">Real people to help you eat and live better, and a programme for the experts who do it.</p>
      <ul className="mt-8 space-y-4">
        {PATHS.map((p) => (
          <li key={p.href}>
            <Link href={p.href} className="glass block rounded-[20px] p-6 transition-colors hover:border-pine">
              <span className="block text-[21px] font-semibold">{p.title}</span>
              <span className="mt-1.5 block text-[16px] text-muted-foreground">{p.body}</span>
              <span className="mt-4 block font-semibold text-pine">{p.cta}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-10 text-center text-[14px] text-muted-foreground">
        <Link href="/admin/login" className="inline-flex min-h-10 items-center underline underline-offset-4">
          FUYL team sign in
        </Link>
      </p>
    </VisitorShell>
  );
}
