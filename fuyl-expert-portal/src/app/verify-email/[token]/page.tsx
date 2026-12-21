import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/kit";
import { verifyEmailToken } from "@/server/email-verify";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

export default function VerifyEmailPage(props: PageProps<"/verify-email/[token]">) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <Logo tagline="Expert partner programme" className="mb-10" />
      <Suspense fallback={<p className="text-muted-foreground">Confirming…</p>}>
        <Result params={props.params} />
      </Suspense>
    </main>
  );
}

async function Result({ params }: { params: PageProps<"/verify-email/[token]">["params"] }) {
  const { token } = await params;
  const r = await verifyEmailToken(token);
  return (
    <div className="glass rounded-[20px] p-7">
      <h1 className="text-[26px] font-semibold">{r.ok ? "Email confirmed" : "This link has expired"}</h1>
      <p className="mt-2 text-[16px] text-muted-foreground">
        {r.ok
          ? r.already
            ? `${r.email} is already confirmed. Nothing more to do.`
            : `Thanks! ${r.email} is confirmed.`
          : "This link is no longer valid: links last 48 hours, and only the newest one works. Sign in and ask for a new one from your profile."}
      </p>
      <Link href="/login" className="mt-6 inline-block font-semibold text-pine hover:underline">
        Continue to your portal
      </Link>
    </div>
  );
}
