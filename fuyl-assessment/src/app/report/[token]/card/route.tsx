import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { reportByToken } from "@/std/service";
import { SHARE_LINE } from "@/std/rules/copy";
import { band as bandOf } from "@/std/score";
import type { Facts } from "@/std/facts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const W = 1080;
const H = 1920;

/**
 * Instagram story card (design, phone report page 6): the Wellness Score only,
 * never the name, BMI, medication or concerns (Frozen Spec, Outputs).
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!rateLimit(`std-card:${clientIp(req)}`, 30, 10 * 60_000).ok) return new Response("Too many requests.", { status: 429 });
  const doc = await reportByToken((await params).token);
  if (!doc) return new Response("Not found", { status: 404 });
  const score = (doc.facts as Facts).scores.wellness;
  const line = SHARE_LINE[bandOf(score)];

  const dir = path.join(process.cwd(), "assets");
  const [logo, f400, f700] = await Promise.all([
    readFile(path.join(dir, "std", "logo-white.png")),
    readFile(path.join(dir, "fonts", "Inter-400.woff")),
    readFile(path.join(dir, "fonts", "Inter-700.woff")),
  ]);
  const r = 250;
  const c = 2 * Math.PI * r;

  return new ImageResponse(
    (
      <div style={{ width: W, height: H, background: "#1f3a2e", display: "flex", flexDirection: "column", alignItems: "center", fontFamily: "Inter", color: "#f5f3ee" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/png;base64,${logo.toString("base64")}`} width={360} height={171} style={{ marginTop: 150 }} alt="" />
        <div style={{ display: "flex", marginTop: 200, fontSize: 52, color: "#c9d6cd" }}>My Wellness Score</div>
        <div style={{ marginTop: 60, width: 560, height: 560, display: "flex", position: "relative", alignItems: "center", justifyContent: "center" }}>
          <svg width="560" height="560" viewBox="0 0 560 560" style={{ position: "absolute", top: 0, left: 0 }}>
            <circle cx="280" cy="280" r={r} fill="none" stroke="#2e5241" strokeWidth="40" />
            <circle
              cx="280"
              cy="280"
              r={r}
              fill="none"
              stroke="#eab38f"
              strokeWidth="40"
              strokeLinecap="round"
              strokeDasharray={`${(c * score) / 100} ${c}`}
              transform="rotate(-90 280 280)"
            />
          </svg>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ display: "flex", fontSize: 210, fontWeight: 700, lineHeight: 1 }}>{score}</div>
            <div style={{ display: "flex", fontSize: 44, color: "#c9d6cd", marginTop: 10 }}>out of 100</div>
          </div>
        </div>
        <div style={{ marginTop: 110, fontSize: 76, fontWeight: 700, textAlign: "center", width: 860, lineHeight: 1.15, display: "flex", justifyContent: "center" }}>{line}</div>
        <div style={{ display: "flex", marginTop: "auto", fontSize: 56, fontWeight: 700, color: "#eab38f" }}>What&apos;s yours?</div>
        <div style={{ display: "flex", marginTop: 30, fontSize: 42, color: "#c9d6cd" }}>Take the free 4-minute assessment</div>
        <div style={{ display: "flex", marginTop: 8, marginBottom: 170, fontSize: 42, color: "#c9d6cd" }}>myfuel.fuyl.in</div>
      </div>
    ),
    {
      width: W,
      height: H,
      fonts: [
        { name: "Inter", data: f400, weight: 400, style: "normal" },
        { name: "Inter", data: f700, weight: 700, style: "normal" },
      ],
      headers: { "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" },
    },
  );
}
