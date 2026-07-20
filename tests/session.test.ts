import { describe, expect, it } from "vitest";
import {
  markSessionPaused,
  markSessionSpeed,
  markSessionStarted,
  markSessionStopped,
  updateSessionFromTelemetry,
} from "../src/session";

describe("walking session accumulation", () => {
  it("integrates elapsed time and distance from speed", () => {
    const started = markSessionStarted(undefined, 3.6, 1_000);
    const update = updateSessionFromTelemetry(started, { speedKmh: 3.6, elapsedSeconds: 0, distanceKm: 0 }, 11_000);

    expect(update.metrics.elapsedSeconds).toBe(10);
    expect(update.metrics.distanceKm).toBeCloseTo(0.01);
  });

  it("preserves the session across pause and resume", () => {
    const started = markSessionStarted(undefined, 3.6, 1_000);
    const paused = markSessionPaused(started, 11_000)!;
    const resumed = markSessionStarted(paused, 3.6, 21_000);
    const update = updateSessionFromTelemetry(resumed, { speedKmh: 3.6 }, 31_000);

    expect(update.metrics.elapsedSeconds).toBe(20);
    expect(update.metrics.distanceKm).toBeCloseTo(0.02);
  });

  it("starts fresh after an explicit stop", () => {
    const started = markSessionStarted(undefined, 3.6, 1_000);
    const stopped = markSessionStopped(started, 11_000)!;
    const restarted = markSessionStarted(stopped, 2, 21_000);

    expect(restarted.elapsedSeconds).toBe(0);
    expect(restarted.distanceKm).toBe(0);
  });

  it("caps time gaps so sleep does not inflate a session", () => {
    const started = markSessionStarted(undefined, 3.6, 1_000);
    const update = updateSessionFromTelemetry(started, { speedKmh: 3.6 }, 121_000);

    expect(update.metrics.elapsedSeconds).toBe(30);
    expect(update.metrics.distanceKm).toBeCloseTo(0.03);
  });

  it("does not start or resume a session from a target speed alone", () => {
    expect(markSessionSpeed(undefined, 3, 1_000)).toBeUndefined();

    const started = markSessionStarted(undefined, 2, 1_000);
    const paused = markSessionPaused(started, 11_000)!;
    const stopped = markSessionStopped(started, 11_000)!;

    expect(markSessionSpeed(paused, 3, 21_000)?.phase).toBe("paused");
    expect(markSessionSpeed(stopped, 3, 21_000)?.phase).toBe("stopped");
  });

  it("updates the target speed of an active session", () => {
    const started = markSessionStarted(undefined, 2, 1_000);
    const changed = markSessionSpeed(started, 3, 11_000)!;

    expect(changed.phase).toBe("active");
    expect(changed.elapsedSeconds).toBe(10);
    expect(changed.lastSpeedKmh).toBe(3);
  });

  it("does not infer belt movement from a reported target speed", () => {
    const update = updateSessionFromTelemetry(undefined, { speedKmh: 4.02 }, 1_000);

    expect(update.state).toBeUndefined();
    expect(update.metrics.speedKmh).toBe(4.02);
  });
});
