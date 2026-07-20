# WELLFIT Controller for Raycast

Control a WELLFIT TM002 walking pad directly from Raycast over Bluetooth. No WELLFIT companion app, cloud account, or local background service is required.

## Screenshots

### Connected walking-pad status

![WELLFIT controller showing a connected, idle walking pad](screenshots/controller-idle.jpg)

### Start, pause, stop, and speed controls

![WELLFIT controller action panel with walking-pad controls and speed presets](screenshots/controller-actions.jpg)

## Features

- Start, pause, and stop the walking pad from Raycast
- Set preset or custom speeds with a configurable safety maximum
- View Bluetooth connection, speed, elapsed time, distance, and calories
- Keep session status and controls in the macOS menu bar
- Display speeds and distances in mph/miles or km/h/kilometers
- Require confirmation before commands that can move the belt
- Connect directly to the treadmill's Bluetooth Fitness Machine Service

## Compatibility

This extension was built and tested with:

- WELLFIT Smart Treadmill TM002
- Bluetooth name `WELLFIT TM Linker`
- macOS with Raycast

It scans for a Fitness Machine Service peripheral whose name starts with `WELLFIT TM`. Other WELLFIT models may expose a different protocol and are not verified.

## Install for local use

Requirements:

- Raycast
- Node.js and npm
- Xcode or the Swift command-line toolchain
- Bluetooth enabled on the Mac

```sh
git clone git@github.com:raxityo/wellfit-controller.git
cd wellfit-controller
npm install
npm run dev
```

Raycast will load the local extension after the build completes. Allow Bluetooth access if macOS prompts for it. You can stop the development process with `Ctrl+C` after the extension appears in Raycast.

## Commands

| Command | Purpose |
| --- | --- |
| Control Walking Pad | View telemetry and access every control |
| Walking Pad Session | Show status and controls in the menu bar |
| Start Walking Pad | Start at the configured speed after confirmation |
| Pause Walking Pad | Pause the current session |
| Stop Walking Pad | Stop the belt immediately |

## Session behavior

The TM002 reports its configured target speed as the current speed even when the belt is stopped, and its FTMS Training Status value remains `Idle` while moving. The extension therefore treats Raycast's explicit Start, Pause, and Stop commands as the reliable session-state source.

The physical remote can still control the treadmill, but session timing and distance in Raycast may not detect remote-initiated start or stop transitions. Distance is accumulated locally from observed speed because this TM002 reports zero for its FTMS distance and elapsed-time fields.

## Apple Health

Apple Health writing is not included. A Raycast extension on macOS cannot request and write HealthKit workout data directly; that requires a signed iPhone or Apple Watch companion app with HealthKit authorization.

## Privacy and safety

All treadmill communication is local over Bluetooth. The extension does not require an account and does not send telemetry to a server.

This software controls motorized exercise equipment. Keep the walking surface clear, use the treadmill's safety equipment, and verify the selected speed before starting the belt.
