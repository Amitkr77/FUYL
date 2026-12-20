import { Suspense } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";
import { HomeHero } from "@/components/home/HomeHero";
import { DEFAULT_ASSISTED_SETTINGS } from "@/chat/settings";
import { getAssistedSettings } from "@/lib/assisted";

// The home page design's typeface (headline extra-bold, body light).
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700", "800"], display: "swap" });

// Rendered per request so the admin's choice of assessments always shows (a static copy made at build
// time, without a database, would show the defaults). Settings are cached in memory, so this stays fast.
export const dynamic = "force-dynamic";

/** Which assessments are switched on (admin → Assisted assessment). */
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
    <div className={jakarta.className}>
      <Suspense>
        <HomeHero standard={standard} assisted={assisted} />
      </Suspense>
    </div>
  );
}
