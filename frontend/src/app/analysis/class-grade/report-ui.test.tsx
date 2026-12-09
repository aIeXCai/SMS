import { describe, expect, it } from "vitest";
import { scoreAxis } from "./report-ui";

describe("class average score axis", () => {
  it("zooms in on differences below one point", () => {
    const axis = scoreAxis([569.58, 569.67, 569.91], 2)!;
    expect(axis.min).toBeLessThan(569.58);
    expect(axis.max).toBeGreaterThan(569.91);
    expect(axis.max - axis.min).toBeLessThan(1);
    expect(axis.stepSize).toBe(0.1);
  });

  it("provides a usable range for equal, zero or missing scores", () => {
    expect(scoreAxis([80, 80], 2)).toEqual({ min: 79.99, max: 80.01, stepSize: 0.01 });
    expect(scoreAxis([0], 2)).toEqual({ min: 0, max: 0.01, stepSize: 0.01 });
    expect(scoreAxis([], 2)).toBeNull();
  });
});
