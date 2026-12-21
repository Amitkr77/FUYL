import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingForm } from "@/components/book/booking-form";
import { Skeleton } from "@/components/kit";
import { VisitorShell } from "@/components/visitor/shell";
import { getBookingPool } from "@/server/queries";

export const metadata: Metadata = {
  title: "Book a free consultation",
  description: "Pick a time for a free 20-minute call. We'll match you with the right FUYL expert for your goals and language.",
};

export default function BookPage() {
  return (
    <VisitorShell>
      <span className="inline-block rounded-full bg-white/70 px-4 py-1.5 text-[15px] font-medium text-pine ring-1 ring-white">Free 20-minute call</span>
      <h1 className="mt-4 text-[34px] leading-[1.15] font-semibold tracking-[-0.025em] sm:text-[40px]">Book a free consultation with a FUYL expert</h1>
      <p className="mt-3 mb-8 text-[18px] text-muted-foreground">Pick a time that suits you. We&apos;ll match you with the right expert for your goals and language.</p>
      <Suspense fallback={<Skeleton className="h-[640px]" />}>
        <Pool />
      </Suspense>
    </VisitorShell>
  );
}

async function Pool() {
  const { days } = await getBookingPool();
  return <BookingForm days={days} />;
}
