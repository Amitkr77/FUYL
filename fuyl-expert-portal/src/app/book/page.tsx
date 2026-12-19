import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingForm } from "@/components/book/booking-form";
import { Skeleton } from "@/components/kit";
import { getBookingPool } from "@/server/queries";

export const metadata: Metadata = {
  title: "Book a free consultation",
  description: "Pick a time for a free 20-minute call. We'll match you with the right FUYL expert for your goals and language.",
};

export default function BookPage() {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-white/70 bg-white/45 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-center justify-between px-5 py-6">
          <span className="text-[30px] leading-none font-semibold tracking-[0.18em]">FUYL</span>
          <a href="https://fuyl.in" className="text-[17px] font-medium underline underline-offset-4">
            Shop Complete+
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-5 py-8">
        <span className="inline-block rounded-full bg-white/70 px-4 py-1.5 text-[15px] font-medium text-pine ring-1 ring-white">Free 20-minute call</span>
        <h1 className="mt-4 text-[34px] leading-[1.15] font-semibold tracking-[-0.025em] sm:text-[40px]">Book a free consultation with a FUYL expert</h1>
        <p className="mt-3 mb-8 text-[18px] text-muted-foreground">Pick a time that suits you. We&apos;ll match you with the right expert for your goals and language.</p>
        <Suspense fallback={<Skeleton className="h-[640px]" />}>
          <Pool />
        </Suspense>
      </main>
    </div>
  );
}

async function Pool() {
  const { days } = await getBookingPool();
  return <BookingForm days={days} />;
}
