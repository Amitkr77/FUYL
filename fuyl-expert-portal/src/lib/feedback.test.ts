import { describe, expect, it } from "vitest";
import { cleanTags, summarise } from "./feedback";

describe("feedback", () => {
  it("averages to one decimal and counts the spread", () => {
    expect(summarise([5, 4, 4, 2])).toEqual({ average: 3.8, count: 4, spread: [0, 1, 0, 2, 1] });
  });
  it("has no average without ratings, and ignores bad values", () => {
    expect(summarise([])).toEqual({ average: null, count: 0, spread: [0, 0, 0, 0, 0] });
    expect(summarise([0, 6, 3.5, 3]).count).toBe(1);
  });
  it("keeps only known tags, once each", () => {
    expect(cleanTags(["rushed", "rushed", "hacked", "on_time"])).toEqual(["rushed", "on_time"]);
  });
});
