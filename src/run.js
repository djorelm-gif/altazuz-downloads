import { execFile } from "node:child_process";

export function run(command, args, env = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024, env: { ...process.env, LC_ALL: "C", ...env } },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

export function runPowerShell(script, env) {
  // Encoded, so that nothing in it is read by the command line.
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], env);
}
