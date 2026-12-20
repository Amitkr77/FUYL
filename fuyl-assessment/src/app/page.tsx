import { Suspense } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";
import { HomeHero } from "@/components/home/HomeHero";

// The home page design's typeface (headline extra-bold, body light).
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700", "800"], display: "swap" });

export default function Home() {
  return (
    <div className={jakarta.className}>
      <Suspense>
        <HomeHero />
      </Suspense>
    </div>
  );
}
