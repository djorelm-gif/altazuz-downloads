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
