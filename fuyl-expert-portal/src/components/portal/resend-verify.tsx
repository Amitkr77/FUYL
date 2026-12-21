"use client";

import { useRouter } from "next/navigation";
import { useAction } from "@/components/use-action";
import { resendVerification } from "@/server/signup-actions";

/**
 * "Not confirmed yet · Send the link again" for the expert's email. In
 * development and demo mode, where emails aren't sent, `devLink` is the link
 * the email would have carried.
 */
export function ResendVerification({ devLink }: { devLink?: string }) {
  const { pending, run } = useAction();
  const router = useRouter();
  return (
    <span className="text-[14px] text-ember-ink">
      Not confirmed yet ·{" "}
      <button type="button" disabled={pending} onClick={() => run(resendVerification, () => router.refresh())} className="font-medium underline disabled:opacity-50">
        Send the link again
      </button>
      {devLink ? (
        <span className="mt-1 block text-muted-foreground">
          Demo mode: emails aren&apos;t sent.{" "}
          <a href={devLink} className="font-medium text-pine underline">
            Open the confirmation link
          </a>
        </span>
      ) : null}
    </span>
  );
}
