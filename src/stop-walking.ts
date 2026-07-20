import { runWithFeedback } from "./feedback";
import { performAction } from "./wellfit";

export default async function command() {
  await runWithFeedback("Stopping walking pad", "Walking pad stopped", () => performAction("stop"));
}
