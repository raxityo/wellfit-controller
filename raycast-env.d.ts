/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** Display Speed In - Choose the unit used by the dashboard and speed presets */
  "speedUnit": "mph" | "kmh",
  /** Starting Speed (km/h) - Applied shortly after Start; 1.0 km/h is about 0.6 mph */
  "startSpeedKmh": string,
  /** Safety Maximum (km/h) - The extension refuses speed requests above this value */
  "maxSpeedKmh": string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `control-walking-pad` command */
  export type ControlWalkingPad = ExtensionPreferences & {}
  /** Preferences accessible in the `walking-session` command */
  export type WalkingSession = ExtensionPreferences & {}
  /** Preferences accessible in the `start-walking` command */
  export type StartWalking = ExtensionPreferences & {}
  /** Preferences accessible in the `pause-walking` command */
  export type PauseWalking = ExtensionPreferences & {}
  /** Preferences accessible in the `stop-walking` command */
  export type StopWalking = ExtensionPreferences & {}
}

declare namespace Arguments {
  /** Arguments passed to the `control-walking-pad` command */
  export type ControlWalkingPad = {}
  /** Arguments passed to the `walking-session` command */
  export type WalkingSession = {}
  /** Arguments passed to the `start-walking` command */
  export type StartWalking = {}
  /** Arguments passed to the `pause-walking` command */
  export type PauseWalking = {}
  /** Arguments passed to the `stop-walking` command */
  export type StopWalking = {}
}
