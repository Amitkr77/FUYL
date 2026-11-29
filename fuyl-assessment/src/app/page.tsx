import { Suspense } from "react";
import { Welcome } from "@/components/flow/Welcome";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { CONSENT_TEXT, DISCLAIMER, TRUST, WELCOME } from "@/kb/copy";
import { DEFAULT_ASSISTED_SETTINGS } from "@/chat/settings";
import { getAssistedSettings } from "@/lib/assisted";

// Rendered per request so the admin's choice of assessments always shows (a static copy made at build
// time, without a database, would show the defaults). Settings are cached in memory, so this stays fast.
export const dynamic = "force-dynamic";

/** Which assessments the welcome screen offers (admin → Assisted assessment). */
async function offered() {
  try {
    const s = await getAssistedSettings();
    return { assisted: s.enabled, standard: s.standardEnabled };
  } catch {
    // No database at build time (or a blip): use the defaults instead of hiding options until the next refresh.
    return { assisted: DEFAULT_ASSISTED_SETTINGS.enabled, standard: DEFAULT_ASSISTED_SETTINGS.standardEnabled };
  }
}

export default async function Home() {
  const { assisted, standard } = await offered();
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-6 sm:py-8">
        <Suspense>
          <Welcome copy={WELCOME} consentText={CONSENT_TEXT} disclaimer={DISCLAIMER} trust={TRUST} assisted={assisted} standard={standard} />
        </Suspense>
      </main>
    </>
  );
}
