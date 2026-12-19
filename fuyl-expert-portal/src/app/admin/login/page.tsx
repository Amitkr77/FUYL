import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { Logo } from "@/components/kit";

export const metadata: Metadata = { title: "FUYL admin sign-in", robots: { index: false } };

export default function AdminLoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-md">
        <Logo tagline="Admin panel" className="mb-8 px-2" />
        <div className="glass rounded-[28px] p-8">
          <h1 className="text-[26px] font-semibold">Sign in</h1>
          <p className="mt-1 mb-6 text-[15px] text-muted-foreground">For the FUYL team only. We send a code to the WhatsApp number on your team record.</p>
          <Suspense>
            <LoginForm admin />
          </Suspense>
        </div>
        <p className="mt-5 px-2 text-[15px] text-muted-foreground">
          FUYL expert?{" "}
          <a href="/login" className="font-medium text-forest underline underline-offset-4">
            Sign in to the expert portal
          </a>
        </p>
      </div>
    </main>
  );
}
