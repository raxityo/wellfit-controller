export type SessionPhase = "active" | "paused" | "stopped";

export type SessionState = {
  phase: SessionPhase;
  elapsedSeconds: number;
  distanceKm: number;
  lastSampleAtMs: number;
  lastSpeedKmh: number;
};

export type SessionMetrics = {
  speedKmh?: number;
  elapsedSeconds?: number;
  distanceKm?: number;
};

export function updateSessionFromTelemetry(
  previous: SessionState | undefined,
  telemetry: SessionMetrics,
  nowMs: number,
): { state: SessionState | undefined; metrics: SessionMetrics } {
  if (!previous) return { state: undefined, metrics: telemetry };

  const state =
    previous.phase === "active" ? advance(previous, telemetry.speedKmh ?? previous.lastSpeedKmh, nowMs) : previous;
  return { state, metrics: withSessionMetrics(telemetry, state) };
}

export function markSessionStarted(previous: SessionState | undefined, speedKmh: number, nowMs: number): SessionState {
  if (previous?.phase === "paused") {
    return { ...previous, phase: "active", lastSampleAtMs: nowMs, lastSpeedKmh: speedKmh };
  }
  return newActiveSession(speedKmh, nowMs, {});
}

export function markSessionSpeed(
  previous: SessionState | undefined,
  speedKmh: number,
  nowMs: number,
): SessionState | undefined {
  if (!previous || previous.phase !== "active") return previous;
  return { ...advance(previous, previous.lastSpeedKmh, nowMs), lastSpeedKmh: speedKmh };
}

export function markSessionPaused(previous: SessionState | undefined, nowMs: number): SessionState | undefined {
  if (!previous) return undefined;
  if (previous.phase !== "active") return { ...previous, phase: "paused", lastSpeedKmh: 0 };
  return { ...advance(previous, previous.lastSpeedKmh, nowMs), phase: "paused", lastSpeedKmh: 0 };
}

export function markSessionStopped(previous: SessionState | undefined, nowMs: number): SessionState | undefined {
  if (!previous) return undefined;
  if (previous.phase !== "active") return { ...previous, phase: "stopped", lastSpeedKmh: 0 };
  return { ...advance(previous, previous.lastSpeedKmh, nowMs), phase: "stopped", lastSpeedKmh: 0 };
}

function newActiveSession(speedKmh: number, nowMs: number, telemetry: SessionMetrics): SessionState {
  return {
    phase: "active",
    elapsedSeconds: telemetry.elapsedSeconds ?? 0,
    distanceKm: telemetry.distanceKm ?? 0,
    lastSampleAtMs: nowMs,
    lastSpeedKmh: speedKmh,
  };
}

function advance(previous: SessionState, speedKmh: number, nowMs: number): SessionState {
  const deltaSeconds = Math.max(0, Math.min((nowMs - previous.lastSampleAtMs) / 1000, 30));
  const averageSpeedKmh = (previous.lastSpeedKmh + speedKmh) / 2;
  return {
    ...previous,
    elapsedSeconds: previous.elapsedSeconds + deltaSeconds,
    distanceKm: previous.distanceKm + (averageSpeedKmh * deltaSeconds) / 3600,
    lastSampleAtMs: nowMs,
    lastSpeedKmh: speedKmh,
  };
}

function withSessionMetrics(telemetry: SessionMetrics, state: SessionState): SessionMetrics {
  return {
    ...telemetry,
    elapsedSeconds: Math.max(telemetry.elapsedSeconds ?? 0, state.elapsedSeconds),
    distanceKm: Math.max(telemetry.distanceKm ?? 0, state.distanceKm),
  };
}
