import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { StdQuiz } from "@/components/std/StdQuiz";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { getAdmin } from "@/lib/admin/auth";
import { getAssistedSettings } from "@/lib/assisted";

export const metadata: Metadata = { title: "Wellness assessment", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * The standard assessment. Shown when it is switched on in Admin → Assisted
 * assessment ("Standard assessment"); signed-in admins can always open it, to
 * preview it before it goes live.
 */
export default async function AssessmentPage() {
  const [settings, admin] = await Promise.all([getAssistedSettings(), getAdmin()]);
  if (!settings.standardEnabled && !admin) redirect("/");
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 flex-col items-center px-4 py-6 sm:py-10">
        {!settings.standardEnabled && (
          <p className="mb-4 rounded-full bg-[#fdf0e3] px-4 py-1.5 text-xs text-[#7a4a12]">Preview: the standard assessment is switched off for visitors.</p>
        )}
        <Suspense>
          <StdQuiz />
        </Suspense>
      </main>
    </>
  );
}
