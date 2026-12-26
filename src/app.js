import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, ipcMain, Menu, net, shell } from "electron";
import { parsePairLink, stationPath } from "./links.js";
import { printSheet, withSheet } from "./print.js";
import { parsePrintRequest } from "./request.js";
import { createSignIn, PICKER, providerOf } from "./sign-in.js";

const PAGES = import.meta.dirname;
const LOCAL_PAGES = ["setup.html", "offline.html", "update.html"].map(
  (name) => pathToFileURL(join(PAGES, name)).href,
);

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

export function openStation(
  appOrigin,
  { print = printSheet, openExternal = (url) => shell.openExternal(url), updates = null } = {},
) {
  const stateFile = join(app.getPath("userData"), "station.json");
  let station = readStation(stateFile);
  let newVersion = null;
  const hebrew = app.getLocale().startsWith("he");

  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: "#0A0A0A",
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
  const showLocal = (page, query = {}) =>
    window
      .loadFile(join(PAGES, page), { query: { lang: hebrew ? "he" : "en", ...query } })
      .catch(() => {});
  const showUpdate = () =>
    showLocal("update.html", {
      "by-itself": updates.byItself ? "1" : "0",
      later: station ? "1" : "0",
    });
  // A required update waits only for an event that this computer prints.
  const showPicker = () => (newVersion ? showUpdate() : load(appOrigin + PICKER));
  const showStation = () => (station ? load(appOrigin + station) : showPicker());
  const remember = (path) => {
    station = path;
    writeFileSync(stateFile, JSON.stringify({ station }));
  };
  const signIn = createSignIn({
    appOrigin,
    openExternal,
    load,
    fetch: (url, options) => net.fetch(url, options),
  });

  registerPrinting(appOrigin, print);
  const fromLocalPage = (url) => LOCAL_PAGES.includes(url.split("?")[0]);
  handle("setup:retry", fromLocalPage, () => void showStation());
  handle("setup:pick", fromLocalPage, () => void showPicker());
  handle("setup:connect", fromLocalPage, (_event, text) => {
    const link = parsePairLink(text, appOrigin);
    if (link) load(link);
    return Boolean(link);
  });
  handle("update:later", fromLocalPage, () => void showStation());
  handle("update:download", fromLocalPage, () => openExternal(`${appOrigin}/downloads`));
  handle("update:install", fromLocalPage, async () => {
    try {
      await updates.install((percent) => {
        if (!window.isDestroyed()) webContents.send("update:progress", percent);
      });
      return true;
    } catch (error) {
      console.error("update", error);
      return false;
    }
  });

  webContents.on("did-navigate", (_event, url) => {
    const path = stationPath(url, appOrigin);
    if (path && path !== station) remember(path);
  });
  webContents.on("did-fail-load", (_event, code, _text, _url, isMainFrame) => {
    const ABORTED = -3;
    if (isMainFrame && code !== ABORTED) showLocal("offline.html");
  });
  webContents.on("will-navigate", (event) => {
    const provider = providerOf(event.url, appOrigin);
    if (provider) signIn.start(provider);
    if (provider || new URL(event.url).origin !== appOrigin) event.preventDefault();
  });
  webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) openExternal(url);
    return { action: "deny" };
  });
  webContents.session.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));

  async function signOut() {
    remember(null);
    await webContents.session.clearStorageData();
    showPicker();
  }

  const t = (he, en) => (hebrew ? he : en);
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: t("תחנת הדפסה", "Print station"),
        submenu: [
          { label: t("אירוע אחר", "Another event"), click: showPicker },
          { label: t("חיבור עם קישור", "Connect with a link"), click: () => showLocal("setup.html") },
          { label: t("רענון", "Refresh"), accelerator: "F5", click: showStation },
          { label: t("מסך מלא", "Full screen"), role: "togglefullscreen" },
          { type: "separator" },
          { label: t("יציאה מהחשבון", "Sign out"), click: signOut },
          { label: t("סגירת התוכנה", "Quit"), role: "quit" },
        ],
      },
      // Paste needs a menu entry for its keyboard shortcut to work.
      {
        label: t("עריכה", "Edit"),
        submenu: [
          { label: t("העתקה", "Copy"), role: "copy" },
          { label: t("הדבקה", "Paste"), role: "paste" },
          { label: t("בחירת הכול", "Select all"), role: "selectAll" },
        ],
      },
    ]),
  );

  async function start() {
    newVersion = (await updates?.check()) ?? null;
    if (newVersion) showUpdate();
    else showStation();
  }
  start();
  return { window, finishSignIn: signIn.finish };
}

function readStation(file) {
  try {
    const { station } = JSON.parse(readFileSync(file, "utf8"));
    return /^\/print-station\/[\w-]+$/.test(station) ? station : null;
  } catch {
    return null; // first launch, or a damaged file: ask for the event again
  }
}
