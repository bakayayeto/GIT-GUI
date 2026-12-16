import { isTauriRuntime } from "./gitBridge";

export const RELEASES_LATEST_URL = "https://github.com/bakayayeto/GIT-GUI/releases/latest";

export interface UpdateAvailability {
  version: string;
  currentVersion: string;
  body: string;
  date?: string;
  install: (onProgress: (percent: number | null) => void) => Promise<void>;
}

/**
 * Checks GitHub Releases `latest.json` via Tauri v2 Ed25519 signed updater plugin.
 * Returns null when up-to-date or when running in browser demo mode.
 */
export async function checkForAppUpdate(): Promise<UpdateAvailability | null> {
  if (!isTauriRuntime()) return null;

  const { check } = await import("@tauri-apps/plugin-updater");
  const { relaunch } = await import("@tauri-apps/plugin-process");

  const update = await check();
  if (!update) return null;

  return {
    version: update.version,
    currentVersion: update.currentVersion,
    body: update.body || "Bug fixes and performance improvements.",
    date: update.date,
    install: async (onProgress) => {
      let downloaded = 0;
      let total = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
          onProgress(0);
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          if (total > 0) {
            onProgress(Math.min(100, Math.round((downloaded / total) * 100)));
          } else {
            onProgress(null);
          }
        } else if (event.event === "Finished") {
          onProgress(100);
        }
      });
      await relaunch();
    },
  };
}
