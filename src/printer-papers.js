import { cupsPapers, PAPERS_SCRIPT, windowsPapers } from "./papers-of.js";
import { run, runPowerShell } from "./run.js";

/** The page sizes of a printer, or of the computer's default one: { current, all }, in millimeters. */
export async function readPrinterPapers(name) {
  if (process.platform === "win32") {
    return windowsPapers(await runPowerShell(PAPERS_SCRIPT, { ALTAZUZ_PRINTER: name ?? "" }));
  }
  return cupsPapers(await run("lpoptions", name ? ["-p", name, "-l"] : ["-l"]));
}
