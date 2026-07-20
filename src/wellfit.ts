import { Cache, environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { ControlAction } from "./domain";
import { Settings } from "./preferences";
import {
  markSessionPaused,
  markSessionSpeed,
  markSessionStarted,
  markSessionStopped,
  SessionState,
  updateSessionFromTelemetry,
} from "./session";

const execFileAsync = promisify(execFile);
const cache = new Cache({ namespace: "wellfit-session-v2" });
const telemetryCacheKey = "latest-telemetry";
const sessionCacheKey = "session-state";
let telemetryRequest: Promise<WellfitTelemetry> | undefined;

export type WellfitTelemetry = {
  success: boolean;
  connected?: boolean;
  speedKmh?: number;
  distanceKm?: number;
  calories?: number;
  elapsedSeconds?: number;
  trainingStatus?: number;
  sessionActive?: boolean;
  error?: string;
};

async function runHelper(arguments_: string[]): Promise<WellfitTelemetry> {
  const helper = join(environment.assetsPath, "wellfit-ble");

  try {
    const { stdout } = await execFileAsync(helper, arguments_, { timeout: 20_000, maxBuffer: 64 * 1024 });
    const result = JSON.parse(stdout.trim()) as WellfitTelemetry;
    if (!result.success) throw new Error(result.error || "Walking pad command failed");
    return result;
  } catch (error) {
    const stdout = isExecFileError(error) ? error.stdout?.trim() : undefined;
    if (stdout) {
      try {
        const result = JSON.parse(stdout) as WellfitTelemetry;
        throw new Error(result.error || "Walking pad command failed");
      } catch (parseError) {
        if (parseError instanceof Error && parseError.message !== "Walking pad command failed") throw parseError;
      }
    }
    throw error instanceof Error ? error : new Error(String(error));
  }
}

export function readTelemetry(): Promise<WellfitTelemetry> {
  if (!telemetryRequest) {
    telemetryRequest = runHelper(["status"])
      .then((telemetry) => {
        const sessionUpdate = updateSessionFromTelemetry(readSessionState(), telemetry, Date.now());
        writeSessionState(sessionUpdate.state);
        const sessionTelemetry = {
          ...telemetry,
          ...sessionUpdate.metrics,
          sessionActive: sessionUpdate.state?.phase === "active",
        };
        cache.set(telemetryCacheKey, JSON.stringify(sessionTelemetry));
        return sessionTelemetry;
      })
      .finally(() => {
        telemetryRequest = undefined;
      });
  }
  return telemetryRequest;
}

export function readCachedTelemetry(): WellfitTelemetry | undefined {
  const cached = cache.get(telemetryCacheKey);
  if (!cached) return undefined;

  try {
    return JSON.parse(cached) as WellfitTelemetry;
  } catch {
    return undefined;
  }
}

export async function performAction(action: ControlAction): Promise<void> {
  await runHelper([action]);
  const now = Date.now();
  writeSessionState(
    action === "pause" ? markSessionPaused(readSessionState(), now) : markSessionStopped(readSessionState(), now),
  );
}

export async function setSpeed(speedKmh: number): Promise<void> {
  await runHelper(["speed", String(speedKmh)]);
  writeSessionState(markSessionSpeed(readSessionState(), speedKmh, Date.now()));
}

export async function startWalking(settings: Settings): Promise<void> {
  await runHelper(["start", String(settings.startSpeedKmh)]);
  writeSessionState(markSessionStarted(readSessionState(), settings.startSpeedKmh, Date.now()));
}

function isExecFileError(error: unknown): error is Error & { stdout?: string } {
  return error instanceof Error && "stdout" in error;
}

function readSessionState(): SessionState | undefined {
  const cached = cache.get(sessionCacheKey);
  if (!cached) return undefined;

  try {
    return JSON.parse(cached) as SessionState;
  } catch {
    return undefined;
  }
}

function writeSessionState(state: SessionState | undefined): void {
  if (state) {
    cache.set(sessionCacheKey, JSON.stringify(state));
  } else {
    cache.remove(sessionCacheKey);
  }
}
