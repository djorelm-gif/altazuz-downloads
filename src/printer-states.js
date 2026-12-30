import { execFile } from "node:child_process";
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
  // Encoded, so that nothing in it is read by the command line.
  const script = Buffer.from(WINDOWS_SCRIPT, "utf16le").toString("base64");
  return windowsStates(
    await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", script]),
  );
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024, env: { ...process.env, LC_ALL: "C" } },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}
