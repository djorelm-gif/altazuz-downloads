import { createRequire } from "node:module";
import { app } from "electron";

const CHECK_LIMIT_MS = 6_000;

/**
 * The newest version is on GitHub. Microsoft's store updates its own copy, and
 * macOS replaces only an app that is signed with a Developer ID; without one
 * the operator downloads the file again.
 */
export function createUpdates() {
  if (!app.isPackaged || process.windowsStore) return null;
  const require = createRequire(import.meta.url);
  const { autoUpdater } = require("electron-updater");
  const byItself = process.platform !== "darwin" || require("../package.json").signed === true;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on("error", (error) => console.error("update", error));

  return {
    byItself,
    /** The version to update to, or null. No internet is no reason to stop. */
    async check() {
      const found = autoUpdater
        .checkForUpdates()
        .then((result) => (result?.isUpdateAvailable ? result.updateInfo.version : null))
        .catch(() => null);
      const limit = new Promise((resolve) => setTimeout(resolve, CHECK_LIMIT_MS, null));
      return Promise.race([found, limit]);
    },
    async install(onProgress) {
      const report = ({ percent }) => onProgress(Math.round(percent));
      autoUpdater.on("download-progress", report);
      try {
        // The download needs a check that ended, also after a slow one.
        await autoUpdater.checkForUpdates();
        await autoUpdater.downloadUpdate();
      } finally {
        autoUpdater.off("download-progress", report);
      }
      autoUpdater.quitAndInstall(true, true);
    },
  };
}
