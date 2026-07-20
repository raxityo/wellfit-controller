export const KILOMETERS_PER_MILE = 1.609344;

export type SpeedUnit = "mph" | "kmh";
export type ControlAction = "pause" | "stop";

export type TelemetryKey = "connected" | "speedKmh" | "distanceKm" | "calories" | "elapsedSeconds" | "trainingStatus";

export type TelemetryUpdate = {
  key: TelemetryKey;
  value: boolean | number;
};

export function parsePositiveNumber(value: string, label: string): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`${label} must be a positive number`);
  }
  return number;
}

export function validateRequestedSpeed(speedKmh: number, maxSpeedKmh: number): number {
  if (!Number.isFinite(speedKmh) || speedKmh <= 0) {
    throw new Error("Speed must be greater than zero");
  }
  if (speedKmh > maxSpeedKmh) {
    throw new Error(`Speed exceeds the ${formatNumber(maxSpeedKmh)} km/h safety maximum`);
  }
  return Math.round(speedKmh * 100) / 100;
}

export function toKmh(speed: number, unit: SpeedUnit): number {
  return unit === "mph" ? speed * KILOMETERS_PER_MILE : speed;
}

export function fromKmh(speedKmh: number, unit: SpeedUnit): number {
  return unit === "mph" ? speedKmh / KILOMETERS_PER_MILE : speedKmh;
}

export function formatSpeed(speedKmh: number | undefined, unit: SpeedUnit): string {
  if (speedKmh === undefined) return "—";
  return `${formatNumber(fromKmh(speedKmh, unit))} ${unit === "mph" ? "mph" : "km/h"}`;
}

export function formatDistance(distanceKm: number | undefined, unit: SpeedUnit): string {
  if (distanceKm === undefined) return "—";
  const distance = unit === "mph" ? distanceKm / KILOMETERS_PER_MILE : distanceKm;
  return `${distance.toFixed(2)} ${unit === "mph" ? "mi" : "km"}`;
}

export function formatElapsed(seconds: number | undefined): string {
  if (seconds === undefined) return "—";
  const wholeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  const remainingSeconds = wholeSeconds % 60;
  return [hours, minutes, remainingSeconds].map((part) => String(part).padStart(2, "0")).join(":");
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
