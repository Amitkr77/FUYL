import { describe, expect, it } from "vitest";
import { changedHunks, diffLines, sameText } from "./text-diff";

describe("diffLines", () => {
  it("marks changed, added and removed lines", () => {
    expect(diffLines("a\nb\nc", "a\nB\nc\nd")).toEqual([
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
      { kind: "added", text: "B" },
      { kind: "same", text: "c" },
      { kind: "added", text: "d" },
    ]);
  });

  it("keeps only lines near changes", () => {
    const lines = diffLines("1\n2\n3\n4\n5\n6\n7", "1\n2\n3\n4\n5\n6\nX");
    expect(changedHunks(lines, 1).map((l) => (l ? `${l.kind[0]}${l.text}` : "…"))).toEqual(["s6", "r7", "aX"]);
    const two = diffLines("1\n2\n3\n4\n5\n6\n7", "X\n2\n3\n4\n5\n6\nY");
    expect(changedHunks(two, 1).map((l) => (l ? l.text : "…"))).toEqual(["1", "X", "2", "…", "6", "7", "Y"]);
  });

  it("treats line endings and outer spaces as the same text", () => {
    expect(sameText("a\r\nb\n", "a\nb")).toBe(true);
    expect(sameText("a", "b")).toBe(false);
  });
});
