"use client";

import { useAction } from "@/components/use-action";
import { resendVerification } from "@/server/signup-actions";

/** "Not confirmed yet · Send the link again" for the expert's email. */
export function ResendVerification() {
  const { pending, run } = useAction();
  return (
    <span className="text-[14px] text-ember-ink">
      Not confirmed yet ·{" "}
      <button type="button" disabled={pending} onClick={() => run(resendVerification)} className="font-medium underline disabled:opacity-50">
        Send the link again
      </button>
    </span>
  );
}
