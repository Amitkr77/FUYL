import type { Metadata } from "next";
import { Suspense } from "react";
import { StdQuiz } from "@/components/std/StdQuiz";
import { SiteHeader } from "@/components/ui/SiteHeader";

export const metadata: Metadata = { title: "Wellness assessment", robots: { index: false } };

/** The standard assessment. */
export default function AssessmentPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 flex-col items-center px-4 py-6 sm:py-10">
        <Suspense>
          <StdQuiz />
        </Suspense>
      </main>
    </>
  );
}
