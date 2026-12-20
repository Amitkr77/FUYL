"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { api, type StateResponse } from "@/lib/client";

const C = {
  bg: "#f5f3ee",
  forest: "#1f3a2e",
  body: "#3d4a43",
  muted: "#5f6b64",
  rust: "#a9472a",
};

const PRIVACY_URL = "https://fuyl.in/policies/privacy-policy";
const FACTS = ["About 3 min", "One tap per question", "Report on screen & email"];

/**
 * Home page (design: "Where does your health stand today?"). Desktop: text on
 * the left, figure on the right. Phone: logo, figure, text, then the button
 * near the bottom of the screen.
 */
export function HomeHero({ standard, assisted }: { standard: boolean; assisted: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [resume, setResume] = useState<null | { percent: number; done: boolean }>(null);
  const expiredLink = params.get("resume") === "expired";

  // Campaign tags and company codes travel with the visitor into the assessment.
  const withParams = (path: string) => {
    const keep = new URLSearchParams();
    params.forEach((v, k) => {
      if (/^utm_|^(c|company)$/.test(k)) keep.set(k, v);
    });
    const q = keep.toString();
    return q ? `${path}?${q}` : path;
  };
  // The main button starts the standard assessment; if only the assisted one is on, that one.
  const start = standard ? "/assessment" : "/chat";

  useEffect(() => {
    if (!assisted) return;
    api<StateResponse>("/api/session")
      .then((r) => {
        if (!r.state || r.mode !== "assisted") return;
        const v = r.state.view;
        setResume({ percent: v.kind === "question" ? Math.round(v.progress * 100) : 100, done: v.kind === "complete" });
      })
      .catch(() => {});
  }, [assisted]);

  return (
    <div className="relative z-10 flex min-h-dvh flex-col" style={{ background: C.bg, color: C.forest }}>
      <div className="mx-auto flex w-full max-w-[1260px] flex-1 flex-col px-[22px] pb-5 pt-5 sm:px-10 lg:pb-9 lg:pt-8 xl:px-0">
        <header className="flex justify-center lg:justify-start">
          <Link href="/" aria-label="FUYL assessment home" className="rounded-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.webp" alt="FUYL" className="h-[30px] w-auto lg:h-[42px]" />
          </Link>
        </header>

        {(resume || expiredLink) && (
          <div className="mx-auto mt-6 w-full max-w-xl lg:mx-0">
            {resume ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl bg-white p-4 text-center shadow-sm sm:flex-row sm:justify-between sm:text-left">
                <div>
                  <p className="font-semibold">Welcome back! Your answers are saved.</p>
                  <p className="mt-0.5 text-sm" style={{ color: C.muted }}>
                    {resume.done ? "Your report is one step away." : `You're ${resume.percent}% through. Pick up where you left off.`}
                  </p>
                </div>
                <button
                  onClick={() => router.push(resume.done ? "/summary" : "/q")}
                  className="inline-flex shrink-0 items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white"
                  style={{ background: C.forest }}
                >
                  Continue <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ) : (
              <p role="status" className="rounded-2xl bg-[#fdf0e3] px-4 py-3 text-center text-sm text-[#7a4a12]">
                That continue link has expired or was already used up. Start again below; it only takes a few minutes.
              </p>
            )}
          </div>
        )}

        <main className="flex flex-1 flex-col lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          {/* Figure: first on the phone, on the right on desktop. */}
          <div className="home-rise order-1 mx-auto mt-4 w-[250px] sm:w-[320px] lg:order-2 lg:mx-0 lg:mr-[85px] lg:mt-0 lg:w-[430px] lg:shrink-0" style={{ animationDelay: "0.15s" }}>
            <Figure />
          </div>

          <div className="order-2 flex flex-1 flex-col text-center lg:order-1 lg:max-w-[560px] lg:flex-none lg:text-left">
            <p className="home-rise mt-6 text-[12px] font-semibold uppercase tracking-[0.16em] sm:text-sm lg:mt-0" style={{ color: C.rust }}>
              Free wellness assessment
            </p>
            <h1
              className="home-rise mx-auto mt-2 max-w-[16ch] text-[2.15rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-5xl lg:mx-0 lg:mt-5 lg:max-w-[11ch] lg:text-[4rem]"
              style={{ animationDelay: "0.05s" }}
            >
              Where does your health stand today?
            </h1>
            <p
              className="home-rise mx-auto mt-3 max-w-[34rem] text-[15px] font-light leading-[1.55] sm:text-lg lg:mx-0 lg:mt-6 lg:text-[21px]"
              style={{ color: C.body, animationDelay: "0.1s" }}
            >
              A 3–minute quiz. A personal report with your Wellness Score, daily lifestyle changes for your priority areas and related common supplements.
            </p>

            {/* On the phone the button sits near the bottom of the screen. */}
            <div className="mt-auto pt-10 lg:mt-8 lg:pt-0">
              <div className="home-rise" style={{ animationDelay: "0.2s" }}>
                <button
                  onClick={() => router.push(withParams(start))}
                  className="inline-flex h-14 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-[15px] font-bold min-[380px]:gap-3 min-[380px]:px-9 min-[380px]:text-[17px] text-white transition-[transform,background-color] hover:-translate-y-0.5 hover:bg-[#2a4a3b] active:translate-y-0 lg:h-[66px] lg:w-auto lg:text-[20px]"
                  style={{ background: C.forest }}
                >
                  Start my free assessment <ArrowRight className="h-5 w-5" aria-hidden />
                </button>
                <ul className="mt-3 flex flex-wrap items-center justify-center gap-x-1 gap-y-1 text-[12px] font-medium tracking-[-0.01em] lg:tracking-normal lg:mt-5 lg:gap-x-3 lg:justify-start lg:text-[16px]" aria-label="About the assessment">
                  {FACTS.map((f, i) => (
                    // On phones the last fact sits on its own line (no leading dot); on desktop all three share one line.
                    <li
                      key={f}
                      className={`flex items-center justify-center gap-1 whitespace-nowrap lg:gap-3 ${i === FACTS.length - 1 ? "basis-full lg:basis-auto" : ""}`}
                    >
                      {i > 0 && (
                        <span aria-hidden className={i === FACTS.length - 1 ? "hidden lg:inline" : undefined} style={{ color: "#b7bdb6" }}>
                          ·
                        </span>
                      )}
                      {f}
                    </li>
                  ))}
                </ul>
                {standard && assisted && (
                  <p className="mt-3 text-sm" style={{ color: C.muted }}>
                    Prefer to answer in your own words?{" "}
                    <button onClick={() => router.push(withParams("/chat"))} className="font-medium underline underline-offset-2 hover:opacity-80" style={{ color: C.forest }}>
                      Try the assisted assessment
                    </button>
                  </p>
                )}
              </div>
            </div>
          </div>
        </main>

        <footer className="mt-3 text-center text-xs leading-relaxed lg:mt-10 lg:text-left lg:text-[15px]" style={{ color: C.muted }}>
          General wellness information, not medical advice. For adults 18+ ·{" "}
          <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:opacity-80">
            Privacy
          </a>
        </footer>
      </div>
    </div>
  );
}

/** The design's figure: arms raised inside soft peach rings (cut off at the top and bottom). */
function Figure() {
  const ink = "#1f3a2e";
  return (
    <svg viewBox="0 0 440 400" className="h-auto w-full" role="img" aria-label="A person with arms raised, inside a circle">
      <circle cx="220" cy="200" r="212" fill="none" stroke="#f0d6c4" strokeWidth="3" />
      <circle cx="220" cy="200" r="191" fill="none" stroke="#efb894" strokeWidth="3" strokeDasharray="7 9" strokeLinecap="round" />
      <circle cx="220" cy="200" r="171" fill="#f4dccb" />
      <circle cx="220" cy="200" r="120" fill="#fbe9dd" />
      <g fill={ink} stroke={ink} strokeLinecap="round" strokeLinejoin="round">
        {/* Arms */}
        <path d="M134 27 L166 90 L196 132" fill="none" strokeWidth="25" />
        <path d="M310 27 L278 90 L246 132" fill="none" strokeWidth="25" />
        {/* Legs */}
        <path d="M204 232 L174 370" fill="none" strokeWidth="30" />
        <path d="M238 232 L286 370" fill="none" strokeWidth="30" />
        {/* Torso, neck and head */}
        <path d="M180 126 Q180 118 190 118 L250 118 Q260 118 260 126 L250 238 L192 238 Z" strokeWidth="6" />
        <rect x="211" y="100" width="18" height="22" strokeWidth="0" />
        <circle cx="220" cy="80" r="28" strokeWidth="0" />
      </g>
    </svg>
  );
}
