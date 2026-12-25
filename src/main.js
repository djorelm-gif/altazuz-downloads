import { app } from "electron";
import { openStation } from "./app.js";

const ORIGIN = new URL(
  (!app.isPackaged && process.env.OMYPIC_URL) || "https://altazuz.com",
).origin;

// A second copy would print every photo twice.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(() => {
    const window = openStation(ORIGIN);
    app.on("second-instance", () => {
      if (window.isMinimized()) window.restore();
      window.focus();
    });
  });
}
