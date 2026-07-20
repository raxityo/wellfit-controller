import {
  Color,
  confirmAlert,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  openExtensionPreferences,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { formatDistance, formatElapsed, formatSpeed, SpeedUnit, toKmh } from "./domain";
import { runWithFeedback } from "./feedback";
import { getSettings, Settings } from "./preferences";
import { performAction, readCachedTelemetry, readTelemetry, setSpeed, startWalking, WellfitTelemetry } from "./wellfit";

export default function Command() {
  const settingsResult = useMemo(() => {
    try {
      return { settings: getSettings() };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, []);
  const settings = settingsResult.settings;
  const [telemetry, setTelemetry] = useState<WellfitTelemetry>(() => readCachedTelemetry() ?? { success: true });
  const [isLoading, setIsLoading] = useState(Boolean(settings));
  const [connectionError, setConnectionError] = useState<string>();

  async function refresh() {
    if (!settings) return;
    setIsLoading(true);
    setConnectionError(undefined);
    try {
      const nextTelemetry = await readTelemetry();
      setTelemetry(nextTelemetry);
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  if (!settings) {
    return (
      <MenuBarExtra icon={Icon.Footprints} tooltip="WELLFIT configuration error">
        <MenuBarExtra.Item title={settingsResult.error || "Invalid preferences"} />
        <MenuBarExtra.Item title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra>
    );
  }

  const active = telemetry.sessionActive === true;
  const title = active
    ? `${formatSpeed(telemetry.speedKmh, settings.speedUnit)} · ${formatElapsed(telemetry.elapsedSeconds)}`
    : undefined;
  const tooltip = connectionError
    ? `WELLFIT unavailable: ${connectionError}`
    : active
      ? `Walking at ${formatSpeed(telemetry.speedKmh, settings.speedUnit)}`
      : "WELLFIT walking pad is idle";

  async function runControl(progressTitle: string, successTitle: string, operation: () => Promise<void>) {
    setIsLoading(true);
    const succeeded = await runWithFeedback(progressTitle, successTitle, operation);
    if (succeeded) {
      await refresh();
    } else {
      setIsLoading(false);
    }
  }

  return (
    <MenuBarExtra
      icon={{ source: Icon.Footprints, tintColor: active ? Color.Green : Color.SecondaryText }}
      title={title}
      tooltip={tooltip}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title={connectionError ? "Walking pad unavailable" : active ? "Walking" : "Idle"}
          subtitle={connectionError || formatSpeed(telemetry.speedKmh, settings.speedUnit)}
          icon={active ? Icon.Footprints : Icon.Circle}
        />
        <MenuBarExtra.Item title="Elapsed" subtitle={formatElapsed(telemetry.elapsedSeconds)} icon={Icon.Clock} />
        <MenuBarExtra.Item
          title="Distance"
          subtitle={formatDistance(telemetry.distanceKm, settings.speedUnit)}
          icon={Icon.Ruler}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Controls">
        {!active ? (
          <MenuBarExtra.Item
            title={`Start at ${formatSpeed(settings.startSpeedKmh, settings.speedUnit)}`}
            icon={Icon.PlayFilled}
            onAction={async () => {
              const confirmed = await confirmAlert({
                title: "Start the walking pad?",
                message: `The belt will begin moving at ${formatSpeed(settings.startSpeedKmh, settings.speedUnit)}.`,
                primaryAction: { title: "Start Belt" },
              });
              if (confirmed) {
                await runControl("Starting walking pad", "Walking pad started", () => startWalking(settings));
              }
            }}
          />
        ) : (
          <MenuBarExtra.Item
            title="Pause"
            icon={Icon.PauseFilled}
            onAction={() => runControl("Pausing walking pad", "Walking pad paused", () => performAction("pause"))}
          />
        )}
        <MenuBarExtra.Item
          title="Stop"
          icon={Icon.StopFilled}
          onAction={() => runControl("Stopping walking pad", "Walking pad stopped", () => performAction("stop"))}
        />
        <SpeedSubmenu
          settings={settings}
          onSetSpeed={(speedKmh) =>
            runControl("Changing speed", `Speed set to ${formatSpeed(speedKmh, settings.speedUnit)}`, () =>
              setSpeed(speedKmh),
            )
          }
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Refresh Status" icon={Icon.ArrowClockwise} onAction={refresh} />
        <MenuBarExtra.Item
          title="Open Controller"
          icon={Icon.Window}
          onAction={() => launchCommand({ name: "control-walking-pad", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item title="Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

function SpeedSubmenu({
  settings,
  onSetSpeed,
}: {
  settings: Settings;
  onSetSpeed: (speedKmh: number) => Promise<void>;
}) {
  const presets = speedPresets(settings.speedUnit)
    .map((displaySpeed) => ({ displaySpeed, speedKmh: toKmh(displaySpeed, settings.speedUnit) }))
    .filter(({ speedKmh }) => speedKmh <= settings.maxSpeedKmh);

  return (
    <MenuBarExtra.Submenu title="Set Speed" icon={Icon.Gauge}>
      {presets.map(({ displaySpeed, speedKmh }) => (
        <MenuBarExtra.Item
          key={displaySpeed}
          title={`${displaySpeed} ${settings.speedUnit === "mph" ? "mph" : "km/h"}`}
          onAction={async () => {
            const confirmed = await confirmAlert({
              title: `Set speed to ${formatSpeed(speedKmh, settings.speedUnit)}?`,
              message: "Make sure the walking surface is clear before changing speed.",
              primaryAction: { title: "Change Speed" },
              dismissAction: { title: "Cancel" },
            });
            if (!confirmed) return;

            await onSetSpeed(speedKmh);
          }}
        />
      ))}
    </MenuBarExtra.Submenu>
  );
}

function speedPresets(unit: SpeedUnit): number[] {
  return unit === "mph" ? [0.5, 1, 1.5, 2, 2.5, 3] : [1, 2, 3, 4, 5, 6];
}
