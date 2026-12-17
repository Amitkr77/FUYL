import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalise } from "@/chat/understand";

/**
 * Safari (iPhone, iPad, Mac) before 16.4 can't parse regex lookbehind
 * (`(?<!…)`, `(?<=…)`): one in a client bundle is a syntax error that stops
 * the whole page from loading. Keep them out of src entirely.
 */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|js|mjs)$/.test(f) ? [p] : [];
  });
}

describe("Safari compatibility", () => {
  it("no regex lookbehind in app code", () => {
    const bad = files(path.join(__dirname, "../src")).filter((f) => /\(\?<[!=]/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });

  it("normalise keeps decimal points and drops other dots", () => {
    expect(normalise("I'm 5.5 ft. tall.")).toBe("i'm 5.5 ft tall");
    expect(normalise(".5 and 6. and v.2")).toBe("5 and 6 and v 2");
  });
});
