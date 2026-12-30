// Shows how this computer's printers are doing, as the print station sees it.
// Usage: npx electron test/states.js [seconds to keep looking]
import { app, BrowserWindow } from "electron";
import { readPrinterStates } from "../src/printer-states.js";

app
  .whenReady()
  .then(async () => {
    const { webContents } = new BrowserWindow({ show: false });
    const until = Date.now() + 1000 * (Number(process.argv.at(-1)) || 0);
    do {
      const start = Date.now();
      const states = await readPrinterStates(await webContents.getPrintersAsync());
      console.log(`${Date.now() - start} ms`, JSON.stringify(states));
      await new Promise((resolve) => setTimeout(resolve, 5000));
    } while (Date.now() < until);
  })
  .then(() => app.exit(0), (error) => {
    console.error(error);
    app.exit(1);
  });
