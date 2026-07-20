import { runWithFeedback } from "./feedback";
import { performAction } from "./wellfit";

export default async function command() {
  await runWithFeedback("Pausing walking pad", "Walking pad paused", () => performAction("pause"));
}
