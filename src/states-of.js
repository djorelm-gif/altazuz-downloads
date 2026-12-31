/** Reads what Windows and CUPS (Mac, Linux) say about their printers. */

// PRINTER_STATUS_* of winspool.h.
const PAPER = 0x8 | 0x10 | 0x40; // jam, out of paper, paper problem
const OFFLINE = 0x80 | 0x1000; // offline, not available
const STOPPED = 0x1 | 0x2 | 0x40000 | 0x100000 | 0x400000; // paused, error, no ribbon, needs a person, door open

/** `printers` as src/winspool.js lists them. */
export function windowsStates(printers) {
  return printers.map(({ name, status, jobs, offline }) => ({
    name,
    jobs,
    trouble: offline || status & OFFLINE ? "offline" : status & PAPER ? "paper" : status & STOPPED ? "stopped" : null,
  }));
}

/** `printers` as Electron lists them, and what `lpstat -o` printed. */
export function cupsStates(printers, lpstat) {
  return printers.map(({ name, options = {} }) => {
    const reasons = options["printer-state-reasons"] ?? "";
    return {
      name,
      // Each line starts with the printer's name and the job's number.
      jobs: lpstat === null
        ? null
        : lpstat.split("\n").filter((line) => line.split(/\s/)[0].replace(/-\d+$/, "") === name).length,
      trouble: /offline|connecting-to-device|shutdown/.test(reasons)
        ? "offline"
        : /media-(empty|needed|jam)/.test(reasons)
          ? "paper"
          : options["printer-state"] === "5" ||
              /paused|door-open|cover-open|marker-supply-empty|-error/.test(reasons)
            ? "stopped"
            : null,
    };
  });
}
