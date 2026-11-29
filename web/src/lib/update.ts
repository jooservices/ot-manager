import { api } from "./api";

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Waits until the application answers again with the given version, which is how the page knows the update
 * finished and the new program is running. While it restarts the old one stops answering, so a failed call is
 * a normal part of the wait. Resolves false when it takes longer than `attempts` tries.
 */
export async function waitForVersion(version: string, attempts = 60, delay = 500): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    const answer = await api.health().catch(() => null);
    if (answer?.version === version) return true;
    await pause(delay);
  }
  return false;
}
