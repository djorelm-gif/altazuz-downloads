import { cupsPapers, windowsPapers } from "./papers-of.js";
import { run } from "./run.js";
import { readWindowsPapers } from "./winspool.js";

/** The page sizes of a printer, or of the computer's default one: { current, all }, in millimeters. */
export async function readPrinterPapers(name) {
  if (process.platform === "win32") {
    return windowsPapers(await readWindowsPapers(name));
  }
  return cupsPapers(await run("lpoptions", name ? ["-p", name, "-l"] : ["-l"]));
}
