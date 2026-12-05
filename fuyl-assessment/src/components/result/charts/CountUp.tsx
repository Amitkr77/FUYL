"use client";

import { useEffect, useRef, useState } from "react";

/** A number that counts up when it scrolls into view. Reduced motion (or no JS) shows the final value. */
export function CountUp({ value, duration = 900, animate = true }: { value: number; duration?: number; animate?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  // When it will count up, start at 0 even in the server-rendered page (no flash of the final number first).
  const [shown, setShown] = useState(animate ? 0 : value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches || value <= 0) {
      // No count-up (returning visit / reduced motion): show the final number on the next frame.
      const r = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(r);
    }
    let raf = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const tick = (t: number) => {
          const k = Math.min(1, (t - start) / duration);
          setShown(Math.round(value * (1 - Math.pow(1 - k, 3))));
          if (k < 1) raf = requestAnimationFrame(tick);
        };
        setShown(0);
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, duration, animate]);

  return (
    <span ref={ref} className="tabular-nums">
      {shown}
    </span>
  );
}
