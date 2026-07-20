import { getPreferenceValues } from "@raycast/api";
import { parsePositiveNumber, SpeedUnit } from "./domain";

type RawPreferences = {
  speedUnit: SpeedUnit;
  startSpeedKmh: string;
  maxSpeedKmh: string;
};

export type Settings = {
  speedUnit: SpeedUnit;
  startSpeedKmh: number;
  maxSpeedKmh: number;
};

export function getSettings(): Settings {
  const preferences = getPreferenceValues<RawPreferences>();
  const startSpeedKmh = parsePositiveNumber(preferences.startSpeedKmh, "Starting Speed");
  const maxSpeedKmh = parsePositiveNumber(preferences.maxSpeedKmh, "Safety Maximum");

  if (startSpeedKmh > maxSpeedKmh) {
    throw new Error("Starting Speed cannot exceed the Safety Maximum");
  }

  return {
    speedUnit: preferences.speedUnit,
    startSpeedKmh,
    maxSpeedKmh,
  };
}
