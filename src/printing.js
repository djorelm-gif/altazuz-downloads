import { ipcMain } from "electron";
import { withSheet } from "./print.js";
import { parsePrintRequest } from "./request.js";

/** Answers a page only when its address is allowed, and never a frame in it. */
export function handle(channel, isAllowed, run) {
  ipcMain.handle(channel, (event, input) => {
    const frame = event.senderFrame;
    if (!frame || frame.parent || !isAllowed(frame.url)) throw new Error("NOT_ALLOWED");
    return run(event, input);
  });
}

export function registerPrinting(appOrigin, print) {
  const fromSite = (url) => new URL(url).origin === appOrigin;
  // One sheet at a time keeps the order of the guests' photos.
  let queue = Promise.resolve();

  handle("printers:list", fromSite, async (event) => {
    const printers = await event.sender.getPrintersAsync();
    return printers.map(({ name, displayName }) => ({ name, displayName }));
  });

  handle("print", fromSite, async (event, input) => {
    const request = parsePrintRequest(input);
    const printers = await event.sender.getPrintersAsync();
    if (printers.length === 0) throw new Error("NO_PRINTER");
    if (request.printerName && !printers.some(({ name }) => name === request.printerName)) {
      throw new Error("PRINTER_NOT_FOUND");
    }
    const job = queue.then(() =>
      withSheet(request, (contents) => print(contents, request)),
    );
    queue = job.catch(() => {});
    await job;
  });
}
