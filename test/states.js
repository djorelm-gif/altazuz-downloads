// Shows how this computer's printers are doing, as the print station sees it.
// On Windows it also shows the page sizes of each printer.
// Usage: npx electron test/states.js [seconds to keep looking]
import { app, BrowserWindow } from "electron";
import { readPrinterPapers } from "../src/printer-papers.js";
import { readPrinterStates } from "../src/printer-states.js";

app
  .whenReady()
  .then(async () => {
    const { webContents } = new BrowserWindow({ show: false });
    if (process.platform === "win32") {
      for (const name of [null, ...(await webContents.getPrintersAsync()).map((printer) => printer.name)]) {
        const { current, all } = await readPrinterPapers(name);
        console.log(name ?? "default", JSON.stringify(current), all.length, JSON.stringify(all.slice(0, 3)));
        if (!all.length) throw new Error("NO_PAGES");
      }
    }
    const until = Date.now() + 1000 * (Number(process.argv.at(-1)) || 0);
    do {
      const start = Date.now();
      const states = await readPrinterStates(await webContents.getPrintersAsync());
      console.log(`${Date.now() - start} ms`, JSON.stringify(states));
      if (process.platform === "win32" && !states.length) throw new Error("NO_PRINTERS");
      await new Promise((resolve) => setTimeout(resolve, 5000));
    } while (Date.now() < until);
  })
  .then(() => app.exit(0), (error) => {
    console.error(error);
    app.exit(1);
  });
