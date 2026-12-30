import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingForm } from "@/components/book/booking-form";
import { Skeleton } from "@/components/kit";
import { VisitorShell } from "@/components/visitor/shell";
import { getBookingPool } from "@/server/queries";
import { REF_RE, getHandoff } from "@/server/assessment-share";
import { assessmentLink } from "@/server/env";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = {
  title: "Book a free consultation",
  description: "Pick a time for a free 20-minute call. We'll match you with the right FUYL expert for your goals and language.",
};

export default function BookPage({ searchParams }: PageProps<"/book">) {
  return (
    <VisitorShell wide>
      <div className="mb-8 max-w-2xl">
        <span className="inline-block rounded-full bg-white/70 px-4 py-1.5 text-[15px] font-medium text-pine ring-1 ring-white">Free 20-minute call</span>
        <h1 className="mt-4 text-[34px] leading-[1.12] font-semibold tracking-[-0.025em] sm:text-[44px]">Talk to a FUYL expert, free</h1>
        <p className="mt-3 text-[18px] text-muted-foreground">Three quick steps: pick a time, tell us what you&apos;d like help with, and confirm your number.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[640px]" />}>
        <Pool searchParams={searchParams} />
      </Suspense>
    </VisitorShell>
  );
}

async function Pool({ searchParams }: { searchParams: PageProps<"/book">["searchParams"] }) {
  // ?ar=… comes from the "Book a Free Consultation" button in the visitor's wellness report.
  const ar = (await searchParams).ar;
  const ref = typeof ar === "string" && REF_RE.test(ar) ? ar : null;
  const [{ days }, settings, handoff] = await Promise.all([getBookingPool(), getSettings(), ref ? getHandoff(ref) : null]);
  if (!days.some((d) => d.slots.length)) {
    return (
      <p className="glass rounded-[20px] p-6 text-[17px] text-muted-foreground">
        All our experts are booked for the coming days. Please check back tomorrow, or write to us from the help page and we&apos;ll find you a time.
      </p>
    );
  }
  return (
    <BookingForm
      days={days}
      confirmWithin={settings.confirmWithin}
      assessmentUrl={assessmentLink("booking_confirmation")}
      report={handoff && ref ? { ref, name: handoff.name, email: handoff.email, phone: handoff.phone, takenAt: handoff.takenAt, wellness: handoff.wellness } : undefined}
    />
  );
}
