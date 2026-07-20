import { describe, expect, it } from "vitest";
import {
  formatElapsed,
  fromKmh,
  toKmh,
  validateRequestedSpeed,
} from "../src/domain";

describe("configuration validation", () => {
  it("enforces the configured safety maximum", () => {
    expect(validateRequestedSpeed(4.25, 6)).toBe(4.25);
    expect(() => validateRequestedSpeed(6.1, 6)).toThrow("safety maximum");
  });
  it("rejects zero and non-numeric speeds", () => {
    expect(() => validateRequestedSpeed(0, 6)).toThrow("greater than zero");
    expect(() => validateRequestedSpeed(Number.NaN, 6)).toThrow("greater than zero");
  });
});

describe("formatting and units", () => {
  it("round trips mph through km/h", () => {
    expect(fromKmh(toKmh(2.5, "mph"), "mph")).toBeCloseTo(2.5);
  });

  it("formats elapsed seconds", () => {
    expect(formatElapsed(3_725)).toBe("01:02:05");
  });
});
