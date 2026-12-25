// Sends one sheet to the computer's default printer, without a dialog.
// It really prints: run it on a build machine with a test printer.
import { app } from "electron";
import { printSheet, withSheet } from "../src/print.js";

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

app.on("window-all-closed", () => {}); // the sheet's window closes before the result is known
setTimeout(() => done(new Error("Timed out")), 60_000).unref();

function done(error) {
  console.log(error ?? "The default printer accepted the sheet");
  app.exit(error ? 1 : 0);
}

app
  .whenReady()
  .then(() =>
    withSheet({ layout: "10x15", dataUrl: PIXEL }, (contents) => printSheet(contents, { layout: "10x15", copies: 1 })),
  )
  .then(() => done(), done);
