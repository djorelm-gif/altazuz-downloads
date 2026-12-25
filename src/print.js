import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BrowserWindow } from "electron";
import { LAYOUTS, pageSizeMicrons, sheetHtml } from "./layout.js";

// Opens the sheet in a hidden window. The HTML goes through a file because a
// photo is larger than the length Chromium accepts for a data: address.
export async function withSheet({ layout, dataUrl, printerPaper }, action) {
  const file = join(tmpdir(), `omypic-${randomUUID()}.html`);
  const window = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  try {
    const image = await measure(window, dataUrl, file);
    await writeFile(file, sheetHtml(layout, dataUrl, image, printerPaper));
    await window.loadFile(file);
    await decode(window);
    return await action(window.webContents);
  } finally {
    window.destroy();
    await rm(file, { force: true });
  }
}

async function measure(window, dataUrl, file) {
  await writeFile(file, `<!doctype html><img src="${dataUrl}">`);
  await window.loadFile(file);
  await decode(window);
  return window.webContents.executeJavaScript(
    "(({ naturalWidth: width, naturalHeight: height }) => ({ width, height }))(document.images[0])",
  );
}

function decode(window) {
  return window.webContents
    .executeJavaScript("Promise.all([...document.images].map((i) => i.decode())).then(() => true)")
    .catch(() => {
      throw new Error("IMAGE_UNREADABLE");
    });
}

// Resolves when the computer accepts the job. That does not prove paper came out:
// an empty or jammed printer still shows only in its print queue.
export function printSheet(contents, { printerName, layout, copies, printerPaper }) {
  return new Promise((resolve, reject) => {
    contents.print(
      {
        silent: true,
        // Left out, the system uses its default printer.
        ...(printerName && { deviceName: printerName }),
        copies,
        printBackground: true,
        margins: { marginType: "none" },
        // Some drivers cut a sheet in two only on a paper size of their own, which
        // is then chosen in the printer's settings on the computer.
        ...(printerPaper
          ? { usePrinterDefaultPageSize: true }
          : { pageSize: pageSizeMicrons(LAYOUTS[layout]) }),
      },
      (accepted, reason) => (accepted ? resolve() : reject(new Error(`PRINT_FAILED: ${reason}`))),
    );
  });
}
