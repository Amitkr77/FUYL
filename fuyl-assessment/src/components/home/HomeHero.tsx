"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Clock3, Mail, MousePointerClick } from "lucide-react";
import { api, type StateResponse } from "@/lib/client";

const C = {
  bg: "#f5f3ee",
  forest: "#1f3a2e",
  body: "#3d4a43",
  muted: "#5f6b64",
  rust: "#a9472a",
};

const PRIVACY_URL = "https://fuyl.in/policies/privacy-policy";
const FACTS = [
  { icon: Clock3, text: "About 3 min" },
  { icon: MousePointerClick, text: "One tap per question" },
  { icon: Mail, text: "Report on screen & email" },
];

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
      <div className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col px-6 sm:px-10 lg:px-16">
        <header className="flex justify-center pt-6 sm:pt-8 lg:justify-start lg:pt-8">
          <Link href="/" aria-label="FUYL assessment home" className="rounded-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.webp" alt="FUYL" className="h-[28px] w-auto lg:h-[36px]" />
          </Link>
        </header>

        {(resume || expiredLink) && (
          <div className="mx-auto mt-8 w-full max-w-xl lg:mx-0">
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

        <main className="flex flex-1 flex-col items-center justify-center py-8 sm:py-12 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center lg:gap-16 lg:py-6">
          {/* Figure: first on the phone, on the right on desktop. Sized to the screen height on laptops. */}
          <div
            className="home-rise w-[min(190px,50vw)] sm:w-[260px] lg:order-2 lg:w-full lg:max-w-[min(420px,58vh)] lg:justify-self-center"
            style={{ animationDelay: "0.15s" }}
          >
            <Figure />
          </div>

          <div className="mt-8 flex w-full flex-col items-center text-center sm:mt-12 lg:order-1 lg:mt-0 lg:items-start lg:text-left">
            <p className="home-rise text-[12px] font-semibold uppercase tracking-[0.18em] lg:text-[13px]" style={{ color: C.rust }}>
              Free wellness assessment
            </p>
            <h1
              className="home-rise mt-4 max-w-[15ch] text-[2.1rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-5xl lg:mt-5 lg:max-w-[12ch] lg:text-[clamp(2.75rem,min(4.4vw,8.2vh),4.25rem)]"
              style={{ animationDelay: "0.05s" }}
            >
              Where does your health stand today?
            </h1>
            <p
              className="home-rise mt-5 max-w-[30rem] text-balance text-[15.5px] font-light leading-[1.6] sm:text-lg lg:mt-6 lg:text-[19px]"
              style={{ color: C.body, animationDelay: "0.1s" }}
            >
              A 3–minute quiz. A personal report with your Wellness Score, daily lifestyle changes for your priority areas and related common supplements.
            </p>

            <div className="home-rise mt-9 flex w-full flex-col items-center lg:mt-10 lg:items-start" style={{ animationDelay: "0.2s" }}>
              <button
                onClick={() => router.push(withParams(start))}
                className="inline-flex h-14 w-full max-w-[400px] items-center justify-center gap-2.5 whitespace-nowrap rounded-full px-6 text-[16px] font-bold text-white shadow-[0_10px_24px_-12px_rgba(31,58,46,0.55)] transition-[transform,background-color] hover:-translate-y-0.5 hover:bg-[#2a4a3b] active:translate-y-0 min-[380px]:text-[17px] lg:h-[60px] lg:w-auto lg:px-9 lg:text-[18px]"
                style={{ background: C.forest }}
              >
                Start my free assessment <ArrowRight className="h-5 w-5" aria-hidden />
              </button>

              <ul
                className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 text-[13px] font-medium lg:justify-start lg:gap-x-6 lg:text-[14.5px]"
                style={{ color: C.body }}
                aria-label="About the assessment"
              >
                {FACTS.map(({ icon: Icon, text }) => (
                  <li key={text} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <Icon className="h-4 w-4 shrink-0" style={{ color: C.rust }} aria-hidden />
                    {text}
                  </li>
                ))}
              </ul>

              {standard && assisted && (
                <p className="mt-7 text-balance text-[13.5px] lg:mt-8 lg:text-[14px]" style={{ color: C.muted }}>
                  Prefer to answer in your own words?{" "}
                  <button
                    onClick={() => router.push(withParams("/chat"))}
                    className="mx-auto mt-1 flex items-center gap-1 font-semibold underline-offset-4 hover:underline sm:mx-0 sm:mt-0 sm:inline-flex"
                    style={{ color: C.forest }}
                  >
                    Try the assisted assessment <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </p>
              )}
            </div>
          </div>
        </main>

        <footer
          className="border-t py-5 text-balance text-center text-[12px] leading-relaxed lg:py-6 lg:text-left lg:text-[13px]"
          style={{ color: C.muted, borderColor: "#e4e0d6" }}
        >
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
