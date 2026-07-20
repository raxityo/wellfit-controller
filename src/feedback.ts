import { showToast, Toast } from "@raycast/api";

export async function runWithFeedback(
  progressTitle: string,
  successTitle: string,
  operation: () => Promise<void>,
): Promise<boolean> {
  await showToast({ style: Toast.Style.Animated, title: progressTitle });

  try {
    await operation();
    await showToast({ style: Toast.Style.Success, title: successTitle });
    return true;
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "WELLFIT command failed",
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}
