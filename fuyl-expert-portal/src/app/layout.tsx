import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "FUYL Expert Portal", template: "%s · FUYL Expert Portal" },
  description: "FUYL Expert Partner Portal: consultations, earnings, codes and content for FUYL experts.",
};

export const viewport: Viewport = { themeColor: "#eaf0ec" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${figtree.variable} h-full antialiased`}>
      <body className="min-h-full">
        {/^(1|true|yes)$/i.test(process.env.DEMO_MODE ?? "") && (
          <p className="border-b border-white/60 bg-white/50 px-4 py-1.5 text-center text-xs text-forest/80 backdrop-blur-md">
            Demo site: sign-in codes appear on screen and no messages are sent. Don&apos;t enter real personal or bank details.
          </p>
        )}
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
