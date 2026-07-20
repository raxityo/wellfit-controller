import { Action, ActionPanel, confirmAlert, Detail, Form, openExtensionPreferences, useNavigation } from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import {
  formatDistance,
  formatElapsed,
  formatSpeed,
  fromKmh,
  SpeedUnit,
  toKmh,
  validateRequestedSpeed,
} from "./domain";
import { runWithFeedback } from "./feedback";
import { getSettings, Settings } from "./preferences";
import { performAction, readTelemetry, setSpeed, startWalking, WellfitTelemetry } from "./wellfit";

type ConnectionState = "connecting" | "connected" | "offline";

type SpeedFormValues = {
  speed: string;
};

export default function Command() {
  const settingsResult = useMemo(() => {
    try {
      return { settings: getSettings() };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, []);
  const settings = settingsResult.settings;
  const [telemetry, setTelemetry] = useState<WellfitTelemetry>({ success: true });
  const [connectionState, setConnectionState] = useState<ConnectionState>("connecting");
  const [connectionError, setConnectionError] = useState<string>();
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!settings) return;
    let disposed = false;

    setConnectionError(undefined);
    setConnectionState("connecting");
    void readTelemetry()
      .then((result) => {
        if (!disposed) {
          setTelemetry(result);
          setConnectionState("connected");
        }
      })
      .catch((error) => {
        if (!disposed) {
          setConnectionState("offline");
          setConnectionError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      disposed = true;
    };
  }, [settings, retryCount]);

  if (!settings) {
    return (
      <Detail
        markdown={`# Configuration error\n\n${settingsResult.error}`}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    );
  }

  const speedKmh = telemetry.speedKmh;
  const equipmentConnected = telemetry.connected;
  const status =
    equipmentConnected === false
      ? "Equipment disconnected"
      : telemetry.sessionActive
        ? "Walking"
        : trainingStatusLabel(telemetry.trainingStatus);
  const stateMessage = connectionError ? `${connectionState}: ${connectionError}` : connectionState;

  return (
    <Detail
      isLoading={connectionState === "connecting"}
      markdown={`# ${formatSpeed(speedKmh, settings.speedUnit)}\n\n${status}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Bluetooth" text={stateMessage} />
          <Detail.Metadata.Label title="Equipment" text={equipmentConnected === false ? "Disconnected" : "Connected"} />
          <Detail.Metadata.Label title="Distance" text={formatDistance(telemetry.distanceKm, settings.speedUnit)} />
          <Detail.Metadata.Label title="Elapsed" text={formatElapsed(telemetry.elapsedSeconds)} />
          <Detail.Metadata.Label title="Calories" text={formatCalories(telemetry.calories)} />
        </Detail.Metadata>
      }
      actions={<ControlActions settings={settings} onRetry={() => setRetryCount((count) => count + 1)} />}
    />
  );
}

function ControlActions({ settings, onRetry }: { settings: Settings; onRetry: () => void }) {
  const presets = speedPresets(settings.speedUnit)
    .map((displaySpeed) => ({ displaySpeed, speedKmh: toKmh(displaySpeed, settings.speedUnit) }))
    .filter(({ speedKmh }) => speedKmh <= settings.maxSpeedKmh);

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action
          title="Start Walking Pad"
          onAction={async () => {
            const confirmed = await confirmAlert({
              title: "Start the walking pad?",
              message: `The belt will begin moving at ${formatSpeed(settings.startSpeedKmh, settings.speedUnit)}.`,
              primaryAction: { title: "Start Belt" },
            });
            if (confirmed) {
              const succeeded = await runWithFeedback("Starting walking pad", "Walking pad started", () =>
                startWalking(settings),
              );
              if (succeeded) onRetry();
            }
          }}
        />
        <Action
          title="Pause Walking Pad"
          onAction={async () => {
            const succeeded = await runWithFeedback("Pausing walking pad", "Walking pad paused", () =>
              performAction("pause"),
            );
            if (succeeded) onRetry();
          }}
        />
        <Action
          title="Stop Walking Pad"
          style={Action.Style.Destructive}
          onAction={async () => {
            const succeeded = await runWithFeedback("Stopping walking pad", "Walking pad stopped", () =>
              performAction("stop"),
            );
            if (succeeded) onRetry();
          }}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Speed Presets">
        {presets.map(({ displaySpeed, speedKmh }) => (
          <Action
            key={displaySpeed}
            title={`Set Speed to ${displaySpeed} ${settings.speedUnit === "mph" ? "mph" : "km/h"}`}
            onAction={async () => {
              const succeeded = await runWithFeedback(
                "Changing speed",
                `Speed set to ${formatSpeed(speedKmh, settings.speedUnit)}`,
                () => setSpeed(speedKmh),
              );
              if (succeeded) onRetry();
            }}
          />
        ))}
        <Action.Push title="Set Custom Speed…" target={<SpeedForm settings={settings} />} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action title="Refresh Status" onAction={onRetry} />
        <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function SpeedForm({ settings }: { settings: Settings }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  const maximum = fromKmh(settings.maxSpeedKmh, settings.speedUnit);

  async function submit(values: SpeedFormValues) {
    try {
      const requested = Number(values.speed);
      const speedKmh = validateRequestedSpeed(toKmh(requested, settings.speedUnit), settings.maxSpeedKmh);
      const confirmed = await confirmAlert({
        title: `Set speed to ${formatSpeed(speedKmh, settings.speedUnit)}?`,
        message: "Make sure the walking surface is clear before changing speed.",
        primaryAction: { title: "Change Speed" },
        dismissAction: { title: "Cancel" },
      });
      if (!confirmed) return;

      const succeeded = await runWithFeedback(
        "Changing speed",
        `Speed set to ${formatSpeed(speedKmh, settings.speedUnit)}`,
        () => setSpeed(speedKmh),
      );
      if (succeeded) pop();
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : String(submissionError));
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Set Speed" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="speed"
        title={`Speed (${settings.speedUnit === "mph" ? "mph" : "km/h"})`}
        placeholder={`Up to ${maximum.toFixed(1)}`}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description text={`Safety maximum: ${formatSpeed(settings.maxSpeedKmh, settings.speedUnit)}`} />
    </Form>
  );
}

function speedPresets(unit: SpeedUnit): number[] {
  return unit === "mph" ? [0.5, 1, 1.5, 2, 2.5, 3] : [1, 2, 3, 4, 5, 6];
}

function trainingStatusLabel(status: number | undefined): string {
  if (status === undefined) return "Ready";
  if (status === 1) return "Idle";
  if (status === 2) return "Warming up";
  if (status === 11) return "Cooling down";
  if (status === 14) return "Pre-workout";
  if (status === 15) return "Post-workout";
  return "Active";
}

function formatCalories(calories: number | undefined): string {
  return calories === undefined ? "—" : `${Math.round(calories)} kcal`;
}
