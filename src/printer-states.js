import { run, runPowerShell } from "./run.js";
import { cupsStates, WINDOWS_SCRIPT, windowsStates } from "./states-of.js";

/**
 * How the printers of this computer are doing: [{ name, jobs, trouble }].
 * What the system can't tell is null, and many drivers tell little.
 */
export async function readPrinterStates(printers) {
  if (process.platform !== "win32") {
    const jobs = await run("lpstat", ["-o"]).catch(() => null);
    return cupsStates(printers, jobs);
  }
  return windowsStates(await runPowerShell(WINDOWS_SCRIPT));
}
