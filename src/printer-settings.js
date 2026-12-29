import { spawn } from "node:child_process";
import { shell } from "electron";
import { settingsOf } from "./settings-of.js";

/** Opens the settings of a printer, or the computer's list of printers. */
export async function openPrinterSettings(printerName) {
  const { url, command, args } = settingsOf(process.platform, printerName);
  if (url) return shell.openExternal(url);
  await new Promise((resolve, reject) => {
    // The name is quoted for printui, which reads its command line by itself.
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsVerbatimArguments: true });
    child.once("spawn", resolve);
    child.once("error", reject);
    child.unref();
  });
}
