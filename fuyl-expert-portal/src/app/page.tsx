import Link from "next/link";
import { Logo } from "@/components/kit";

const FACES = [
  { href: "/dashboard", title: "Expert portal", body: "Dashboard, consultations and availability, earnings and codes, recommendations, content." },
  { href: "/join", title: "Become a FUYL expert", body: "Profession, profile, documents, agreement and payout details." },
  { href: "/book", title: "Book a free consultation", body: "The website widget visitors use to request a 20-minute call." },
];

export default function Home() {
  return (
    <main className="min-h-dvh">
      <div className="bg-forest px-6 py-6 text-white sm:px-10">
        <Logo tagline="Expert partner programme" inline />
      </div>
      <div className="mx-auto max-w-5xl px-6 py-12 sm:px-10">
        <h1 className="text-[34px] font-semibold tracking-tight sm:text-[42px]">FUYL Expert Partner Portal</h1>
        <p className="mt-2 max-w-2xl text-[17px] text-muted-foreground">
          Nutritionists, dietitians, doctors, trainers, yoga instructors and coaches take Free Consultation leads, share their code and
          earn on every FUYL Complete+ order they drive.
        </p>
        <ul className="mt-10 grid gap-5 md:grid-cols-3">
          {FACES.map((f) => (
            <li key={f.href}>
              <Link href={f.href} className="block h-full glass rounded-[20px] p-6 transition-colors hover:border-pine">
                <span className="block text-[20px] font-semibold">{f.title}</span>
                <span className="mt-2 block text-muted-foreground">{f.body}</span>
                <span className="mt-5 block font-semibold text-pine">Open →</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
