import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/ui/SiteHeader";

export const metadata: Metadata = { title: "Report no longer available", robots: { index: false, follow: false } };

/** Links in emails from the earlier assessment land here: those reports have been retired. */
export default function RetiredReport() {
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="glass-strong w-full max-w-md rounded-[var(--radius-glass)] p-10 text-center">
          <h1 className="font-display text-3xl text-forest sm:text-4xl">This report is no longer available</h1>
          <p className="mt-3 text-[15px] text-muted">
            We&rsquo;ve replaced our earlier assessment with a new one. It takes about 3 minutes and gives you a fresh report.
          </p>
          <Link href="/assessment" className="mt-8 inline-flex h-12 items-center rounded-full bg-forest px-7 text-sm font-medium text-white">
            Take the new assessment
          </Link>
        </div>
      </main>
    </>
  );
}
