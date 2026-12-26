import { app } from "electron";
import { openApp } from "./app.js";
import { SCHEME } from "./sign-in.js";
import { createUpdates } from "./updates.js";

const ORIGIN = new URL(
  (!app.isPackaged && process.env.OMYPIC_URL) || "https://altazuz.com",
).origin;

// A second copy would print every photo twice.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let running = null;
  const comeBack = (address) => {
    if (!running) return;
    const { window, finishSignIn } = running;
    if (window.isMinimized()) window.restore();
    window.focus();
    if (address) finishSignIn(address);
  };
  // The browser opens the app's address: macOS tells the running app, and
  // Windows starts a second copy with it.
  if (app.isPackaged) app.setAsDefaultProtocolClient(SCHEME);
  app.on("open-url", (event, address) => {
    event.preventDefault();
    comeBack(address);
  });
  app.on("second-instance", (_event, args) => {
    comeBack(args.find((arg) => arg.startsWith(`${SCHEME}:`)));
  });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(() => {
    running = openApp(ORIGIN, { updates: createUpdates() });
  });
}
