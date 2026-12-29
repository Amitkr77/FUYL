import { describe, expect, it } from "vitest";
import { bandLabels, DEFAULT_MATRIX, matrixProblems, maxScore, rateFor, scorePractice } from "./score";

describe("score matrix", () => {
  it("adds up the points and reads off the rate", () => {
    const s = scorePractice({ clients: 1, fee: 1, years: 2, standing: 1 }, DEFAULT_MATRIX);
    expect(s.score).toBe(6);
    expect(s.rate).toBe(200);
    expect(s.breakdown).toEqual({ clients: 2, fee: 1, years: 2, standing: 1 });
  });

  it("matches every band on FUYL's sheet", () => {
    expect([0, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => rateFor(n, DEFAULT_MATRIX))).toEqual([150, 150, 175, 175, 200, 200, 250, 250, 300, 300]);
    expect(maxScore(DEFAULT_MATRIX)).toBe(10);
    expect(bandLabels(DEFAULT_MATRIX)).toEqual(["0 to 2", "3 to 4", "5 to 6", "7 to 8", "9 to 10"]);
  });

  it("caps follow from the points: under 20 clients tops out at ₹200, 20 to 60 at ₹250", () => {
    expect(scorePractice({ clients: 0, fee: 2, years: 2, standing: 2 }, DEFAULT_MATRIX).rate).toBe(200);
    expect(scorePractice({ clients: 1, fee: 2, years: 2, standing: 2 }, DEFAULT_MATRIX).rate).toBe(250);
    expect(scorePractice({ clients: 2, fee: 2, years: 2, standing: 2 }, DEFAULT_MATRIX).rate).toBe(300);
  });

  it("flags a broken matrix", () => {
    expect(matrixProblems(DEFAULT_MATRIX)).toEqual([]);
    expect(matrixProblems({ ...DEFAULT_MATRIX, bands: [{ min: 1, rate: 150 }] })).toContain("The first score band must start at 0.");
    expect(matrixProblems({ ...DEFAULT_MATRIX, bands: [{ min: 0, rate: 150 }, { min: 0, rate: 200 }] })).toContain("Two score bands start at the same score.");
  });
});
