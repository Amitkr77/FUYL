import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/kit";
import { HelpForm } from "@/components/visitor/help-form";
import { VisitorShell } from "@/components/visitor/shell";
import { getSettings } from "@/server/settings";
import { bookingContext, bookingLabel } from "@/server/support";

export const metadata: Metadata = {
  title: "Get help with your consultation",
  description: "Tell FUYL what went wrong with your Free Consultation and we'll email you back.",
  robots: { index: false },
};

export default function HelpPage(props: PageProps<"/help">) {
  return (
    <VisitorShell help={false}>
      <h1 className="text-[34px] leading-[1.15] font-semibold tracking-[-0.025em]">How can we help?</h1>
      <Suspense fallback={<Skeleton className="mt-8 h-[640px]" />}>
        <Help searchParams={props.searchParams} />
      </Suspense>
    </VisitorShell>
  );
}

async function Help({ searchParams }: { searchParams: PageProps<"/help">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  const ref = typeof sp.ref === "string" ? sp.ref : undefined;
  const [booking, settings] = await Promise.all([bookingContext(ref), getSettings()]);
  const subject = encodeURIComponent(booking ? `Help with my FUYL consultation (${bookingLabel(booking.slotStart)})` : "Help with my FUYL consultation");
  return (
    <>
      <p className="mt-3 mb-6 text-[18px] text-muted-foreground">
        Tell us what went wrong and we&apos;ll email you back within {settings.supportReplyWithin}. Can&apos;t join a call right now? Choose that option and we&apos;ll get to it
        first.
      </p>
      {booking ? (
        <div className="glass mb-6 rounded-[20px] p-5">
          <p className="text-[15px] text-muted-foreground">About your Free Consultation</p>
          <p className="mt-1 text-[19px] font-semibold">{bookingLabel(booking.slotStart, booking.expertName)}</p>
        </div>
      ) : null}
      <HelpForm bookingRef={booking?.requestId} name={booking?.name} email={booking?.email} phone={booking?.phone.replace(/^\+91/, "")} />
      <p className="mt-8 text-center text-[16px] text-muted-foreground">
        Prefer email? Write to{" "}
        <a href={`mailto:${settings.supportEmail}?subject=${subject}`} className="font-medium text-foreground underline underline-offset-4">
          {settings.supportEmail}
        </a>
      </p>
    </>
  );
}
