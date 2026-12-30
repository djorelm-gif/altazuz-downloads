import { ipcMain } from "electron";
import { withSheet } from "./print.js";
import { readPrinterPapers } from "./printer-papers.js";
import { openPrinterSettings } from "./printer-settings.js";
import { readPrinterStates } from "./printer-states.js";
import { parsePrintRequest } from "./request.js";

/** Answers a page only when its address is allowed, and never a frame in it. */
export function handle(channel, isAllowed, run) {
  ipcMain.handle(channel, (event, input) => {
    const frame = event.senderFrame;
    if (!frame || frame.parent || !isAllowed(frame.url)) throw new Error("NOT_ALLOWED");
    return run(event, input);
  });
}

export function registerPrinting(
  appOrigin,
  print,
  openSettings = openPrinterSettings,
  readStates = readPrinterStates,
  readPapers = readPrinterPapers,
) {
  const fromSite = (url) => new URL(url).origin === appOrigin;
  // One sheet at a time keeps the order of the guests' photos. Each printer has
  // a queue of its own, so that one that hangs doesn't hold the other.
  const queues = new Map();

  handle("printers:list", fromSite, async (event) => {
    const printers = await event.sender.getPrintersAsync();
    return printers.map(({ name, displayName }) => ({ name, displayName }));
  });

  handle("printers:states", fromSite, async (event) => readStates(await event.sender.getPrintersAsync()));

  // Only a printer of this computer, and never words of the page's own.
  const known = async ({ sender }, name) => {
    const printers = await sender.getPrintersAsync();
    if (name && !printers.some((printer) => printer.name === name)) throw new Error("PRINTER_NOT_FOUND");
    return name || null;
  };
  handle("printers:settings", fromSite, async (event, name) => openSettings(await known(event, name)));
  handle("printers:papers", fromSite, async (event, name) => readPapers(await known(event, name)));

  handle("print", fromSite, async (event, input) => {
    const request = parsePrintRequest(input);
    const printers = await event.sender.getPrintersAsync();
    if (printers.length === 0) throw new Error("NO_PRINTER");
    if (request.printerName && !printers.some(({ name }) => name === request.printerName)) {
      throw new Error("PRINTER_NOT_FOUND");
    }
    const queue = queues.get(request.printerName) ?? Promise.resolve();
    const job = queue.then(() =>
      withSheet(request, (contents) => print(contents, request)),
    );
    queues.set(request.printerName, job.catch(() => {}));
    await job;
  });
}
