import { confirmAlert } from "@raycast/api";
import { formatSpeed } from "./domain";
import { runWithFeedback } from "./feedback";
import { getSettings } from "./preferences";
import { startWalking } from "./wellfit";

export default async function command() {
  const settings = getSettings();
  const confirmed = await confirmAlert({
    title: "Start the walking pad?",
    message: `The belt will begin moving at ${formatSpeed(settings.startSpeedKmh, settings.speedUnit)}.`,
    primaryAction: { title: "Start Belt" },
  });

  if (!confirmed) return;

  await runWithFeedback("Starting walking pad", "Walking pad started", () => startWalking(settings));
}
