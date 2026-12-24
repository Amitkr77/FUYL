"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Panel } from "@/components/kit";
import { Button, buttonVariants } from "@/components/ui/button";

/** Shown when a page in this section fails to load, instead of a blank screen. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md items-center px-4 py-10">
      <Panel className="w-full p-6 text-center">
        <h1 className="text-lg font-semibold text-forest">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your application didn&rsquo;t load. Anything you already saved is safe. Try again, and if it keeps happening, check your connection or come back in a few minutes.
        </p>
        {error.digest ? <p className="mt-2 text-xs text-muted-foreground">Reference: {error.digest}</p> : null}
        <div className="mt-5 flex justify-center gap-2">
          <Button onClick={() => reset()}>Try again</Button>
          <Link href="/join" className={buttonVariants({ variant: "outline" })}>
            Back to your application
          </Link>
        </div>
      </Panel>
    </div>
  );
}
