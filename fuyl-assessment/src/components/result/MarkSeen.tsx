"use client";

import { useEffect } from "react";

/**
 * Remembers that this report has been seen, so the reveal (count-up, fill,
 * staggered tiles) plays only the first time — returning visits show the
 * final state at once. The server reads the cookie before rendering.
 */
export function MarkSeen({ cookie }: { cookie: string }) {
  useEffect(() => {
    const t = setTimeout(() => {
      document.cookie = `${cookie}=1; Max-Age=${60 * 60 * 24 * 90}; Path=/; SameSite=Lax`;
    }, 2500);
    return () => clearTimeout(t);
  }, [cookie]);
  return null;
}
