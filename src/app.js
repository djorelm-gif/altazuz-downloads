import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, ipcMain, Menu, shell } from "electron";
import { parsePairLink, stationPath } from "./links.js";
import { printSheet, withSheet } from "./print.js";
import { parsePrintRequest } from "./request.js";

const PAGES = import.meta.dirname;
const LOCAL_PAGES = ["setup.html", "offline.html"].map((name) => pathToFileURL(join(PAGES, name)).href);

function handle(channel, isAllowed, run) {
  ipcMain.handle(channel, (event, input) => {
    const frame = event.senderFrame;
    if (!frame || frame.parent || !isAllowed(frame.url)) throw new Error("NOT_ALLOWED");
    return run(event, input);
  });
}

function registerPrinting(appOrigin, print) {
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

export function openStation(appOrigin, { print = printSheet } = {}) {
  const stateFile = join(app.getPath("userData"), "station.json");
  let station = readStation(stateFile);

  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: "#05261E",
    webPreferences: {
      preload: join(PAGES, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const { webContents } = window;
  // did-fail-load shows the offline page, so a failed load needs nothing here.
  const load = (url) => window.loadURL(url).catch(() => {});
  const showSetup = () => window.loadFile(join(PAGES, "setup.html"));
  const showStation = () => (station ? load(appOrigin + station) : showSetup());

  registerPrinting(appOrigin, print);
  const fromLocalPage = (url) => LOCAL_PAGES.includes(url);
  handle("setup:retry", fromLocalPage, () => void showStation());
  handle("setup:connect", fromLocalPage, (_event, text) => {
    const link = parsePairLink(text, appOrigin);
    if (link) load(link);
    return Boolean(link);
  });

  webContents.on("did-navigate", (_event, url) => {
    const path = stationPath(url, appOrigin);
    if (!path || path === station) return;
    station = path;
    writeFileSync(stateFile, JSON.stringify({ station }));
  });
  webContents.on("did-fail-load", (_event, code, _text, _url, isMainFrame) => {
    const ABORTED = -3;
    if (isMainFrame && code !== ABORTED) window.loadFile(join(PAGES, "offline.html"));
  });
  webContents.on("will-navigate", (event) => {
    if (new URL(event.url).origin !== appOrigin) event.preventDefault();
  });
  webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  webContents.session.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "תחנת הדפסה",
        submenu: [
          { label: "חיבור לאירוע אחר", click: showSetup },
          { label: "רענון", accelerator: "F5", click: showStation },
          { label: "מסך מלא", role: "togglefullscreen" },
          { type: "separator" },
          { label: "יציאה", role: "quit" },
        ],
      },
      // Paste needs a menu entry for its keyboard shortcut to work.
      { label: "עריכה", submenu: [{ label: "העתקה", role: "copy" }, { label: "הדבקה", role: "paste" }] },
    ]),
  );
  showStation();
  return window;
}

function readStation(file) {
  try {
    const { station } = JSON.parse(readFileSync(file, "utf8"));
    return /^\/print-station\/[\w-]+$/.test(station) ? station : null;
  } catch {
    return null; // first launch, or a damaged file: ask for the link again
  }
}
