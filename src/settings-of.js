/**
 * Where a computer keeps the settings of a printer. Windows opens the driver's
 * own window (paper, cutting, finish), and every sheet starts from what is
 * chosen there. A Mac has one page for all the printers.
 */
export function settingsOf(platform, printerName) {
  if (platform === "darwin")
    return { url: "x-apple.systempreferences:com.apple.Print-Scan-Settings.extension" };
  // A quote would end the name early. Windows then shows the list instead.
  if (!printerName || /["\r\n]/.test(printerName)) return { url: "ms-settings:printers" };
  return { command: "rundll32.exe", args: ["printui.dll,PrintUIEntry", "/e", "/n", `"${printerName}"`] };
}
