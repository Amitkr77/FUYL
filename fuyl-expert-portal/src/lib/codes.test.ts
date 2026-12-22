import { describe, expect, it } from "vitest";
import { codeCandidates } from "./codes";

describe("codeCandidates", () => {
  it("builds FE + profession + first name + discount", () => {
    expect(codeCandidates("Anupam Verma", "nutritionist", 10)[0]).toBe("FENRANUPAM10");
    expect(codeCandidates("Dr. Kavya Iyer", "doctor", 7.5)[0]).toBe("FEDRKAVYA8");
    expect(codeCandidates("Kavya Iyer", "yoga_instructor", 15)[0]).toBe("FEYTKAVYA15");
  });

  it("adds a number before the discount when the code is taken, and stays within 20 characters", () => {
    const c = codeCandidates("Bartholomew Smith", "other", 10);
    expect(c[1]).toBe("FEOTBARTHOLOME210");
    expect(c.every((x) => /^[A-Z0-9]{4,20}$/.test(x))).toBe(true);
  });
});
