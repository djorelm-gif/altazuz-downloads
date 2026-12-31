import { run } from "./run.js";
import { cupsStates, windowsStates } from "./states-of.js";
import { readWindowsPrinters } from "./winspool.js";

/**
 * How the printers of this computer are doing: [{ name, jobs, trouble }].
 * What the system can't tell is null, and many drivers tell little.
 */
export async function readPrinterStates(printers) {
  if (process.platform !== "win32") {
    const jobs = await run("lpstat", ["-o"]).catch(() => null);
    return cupsStates(printers, jobs);
  }
  return windowsStates(await readWindowsPrinters());
}
