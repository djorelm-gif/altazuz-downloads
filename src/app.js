import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { app, BaseWindow, BrowserWindow, Menu, net, shell, systemPreferences, WebContentsView } from "electron";
import { boothPath, parsePairLink, stationPath } from "./links.js";
import { registerMagnets } from "./magnets.js";
import { printSheet } from "./print.js";
import { handle, registerPrinting } from "./printing.js";
import { createSignIn, PICKER, providerOf } from "./sign-in.js";

const PAGES = import.meta.dirname;
const LOCAL_PAGES = ["setup.html", "offline.html", "update.html", "tabs.html"].map(
  (name) => pathToFileURL(join(PAGES, name)).href,
);
const MANAGE = "/dashboard";
/** The site keeps this part on the computer: public/magnets-sw.js. */
const MAGNETS = "/dashboard/magnets";
const DAY_MS = 24 * 60 * 60 * 1000;
const TABS_HEIGHT = 48;
const BLACK = "#0A0A0A";
const SAFE = { sandbox: true, contextIsolation: true, nodeIntegration: false };

/**
 * One window with the site's dashboard and the print station. Both stay open,
 * so photos keep printing while the operator manages events. The magnets have a
 * tab too, which opens their part of the dashboard. The booth opens in a window
 * of its own, over the whole screen.
 */
export function openApp(
  appOrigin,
  { print = printSheet, openSettings, openExternal = (url) => shell.openExternal(url), updates = null, photos } = {},
) {
  const stateFile = join(app.getPath("userData"), "station.json");
  const saved = readState(stateFile);
  let { station } = saved;
  // A required update waits only when this computer prints an event, or had a
  // booth open in the last day. Restarting in the middle must not stop guests.
  const midEvent = Date.now() - saved.booth < DAY_MS;
  let newVersion = null;
  let active = "manage";
  let boothWindow = null;
  const hebrew = app.getLocale().startsWith("he");
  const t = (he, en) => (hebrew ? he : en);

  const window = new BaseWindow({ width: 1280, height: 860, backgroundColor: BLACK, title: "Altazuz" });
  const newView = () => {
    const view = new WebContentsView({
      webPreferences: { ...SAFE, preload: join(PAGES, "preload.cjs"), backgroundThrottling: false },
    });
    view.setBackgroundColor(BLACK);
    window.contentView.addChildView(view);
    return view;
  };
  const views = { manage: newView(), print: newView(), tabs: newView() };
  const contentsOf = (name) => views[name].webContents;
  const paneOf = (contents) => (contents === contentsOf("print") ? "print" : "manage");

  const layOut = () => {
    const { width, height } = window.getContentBounds();
    views.tabs.setBounds({ x: 0, y: 0, width, height: TABS_HEIGHT });
    for (const name of ["manage", "print"]) {
      views[name].setBounds({ x: 0, y: TABS_HEIGHT, width, height: Math.max(0, height - TABS_HEIGHT) });
    }
  };
  window.on("resize", layOut);
  layOut();

  // did-fail-load shows the offline page, so a failed load needs nothing here.
  const load = (name, url) => contentsOf(name).loadURL(url).catch(() => {});
  const showLocal = (name, page, query = {}) =>
    contentsOf(name)
      .loadFile(join(PAGES, page), { query: { lang: t("he", "en"), ...query } })
      .catch(() => {});
  const showUpdate = (name) =>
    showLocal(name, "update.html", {
      "by-itself": updates.byItself ? "1" : "0",
      later: station || midEvent ? "1" : "0",
    });
  const showPicker = () => (newVersion ? showUpdate("print") : load("print", appOrigin + PICKER));
  const goHome = (name) => {
    if (name === "print") return station ? load(name, appOrigin + station) : showPicker();
    return newVersion ? showUpdate(name) : load(name, appOrigin + MANAGE);
  };
  const save = (changes) => writeFileSync(stateFile, JSON.stringify(Object.assign(saved, changes)));
  const remember = (path) => {
    station = path;
    save({ station });
  };

  const isMagnets = (url) => {
    const { origin, pathname } = new URL(url || "about:blank");
    return origin === appOrigin && (pathname === MAGNETS || pathname.startsWith(`${MAGNETS}/`));
  };
  /** The dashboard has two tabs: which one is lit follows from its page. */
  const showTab = () => {
    const tab = active === "manage" && isMagnets(contentsOf("manage").getURL()) ? "magnets" : active;
    contentsOf("tabs").send("tabs:active", tab);
  };
  function openTab(tab) {
    if (tab === "print") return select("print");
    select("manage");
    const url = contentsOf("manage").getURL();
    // An update that is needed, or a sign-in, comes first.
    if (newVersion || url.startsWith(`${appOrigin}/login`)) return;
    if (tab === "magnets" && !isMagnets(url)) load("manage", appOrigin + MAGNETS);
    else if (tab === "manage" && isMagnets(url)) load("manage", appOrigin + MANAGE);
  }

  function select(name) {
    active = name;
    // The hidden tab stays underneath and keeps working.
    window.contentView.addChildView(views[name]);
    showTab();
    contentsOf(name).focus();
    const url = contentsOf(name).getURL();
    // Not opened yet, or waiting for a sign-in that the other tab finished.
    if (!url || url.startsWith(`${appOrigin}/login`)) goHome(name);
  }

  // The site signs in for one window address; the pane that asked then goes on.
  const signIn = createSignIn({
    appOrigin,
    openExternal,
    fetch: (url, options) => net.fetch(url, options),
    load: async (url) => {
      const name = active;
      await load(name, url);
      if (name === "manage" && url.includes("/auth/app?")) goHome(name);
    },
  });

  function openBooth(url) {
    save({ booth: Date.now() });
    if (boothWindow) boothWindow.loadURL(url).catch(() => {});
    else {
      boothWindow = new BrowserWindow({
        fullscreen: true,
        backgroundColor: BLACK,
        autoHideMenuBar: true,
        webPreferences: { ...SAFE, backgroundThrottling: false },
      });
      boothWindow.on("closed", () => {
        boothWindow = null;
      });
      const { webContents } = boothWindow;
      // Esc brings back the frame of the window, where it can be closed.
      webContents.on("before-input-event", (_event, { type, key }) => {
        if (type === "keyDown" && key === "Escape") boothWindow?.setFullScreen(false);
      });
      webContents.on("will-navigate", (event) => {
        if (new URL(event.url).origin !== appOrigin) event.preventDefault();
      });
      webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      boothWindow.loadURL(url).catch(() => {});
    }
    boothWindow.focus();
  }

  registerPrinting(appOrigin, print, openSettings);
  registerMagnets(appOrigin, contentsOf("manage"), { base: photos });
  const fromLocalPage = (url) => LOCAL_PAGES.includes(url.split("?")[0]);
  handle("tabs:select", fromLocalPage, (_event, name) => {
    if (["manage", "magnets", "print"].includes(name)) openTab(name);
  });
  handle("setup:retry", fromLocalPage, (event) => void goHome(paneOf(event.sender)));
  handle("setup:magnets", fromLocalPage, () => void load("manage", appOrigin + MAGNETS));
  handle("setup:pick", fromLocalPage, () => void showPicker());
  handle("setup:connect", fromLocalPage, (_event, text) => {
    const link = parsePairLink(text, appOrigin);
    if (link) load("print", link);
    return Boolean(link);
  });
  handle("update:later", fromLocalPage, () => {
    newVersion = null; // until the next start
    for (const name of ["manage", "print"]) goHome(name);
  });
  handle("update:download", fromLocalPage, () => openExternal(`${appOrigin}/downloads`));
  handle("update:install", fromLocalPage, async (event) => {
    try {
      await updates.install((percent) => {
        if (!event.sender.isDestroyed()) event.sender.send("update:progress", percent);
      });
      return true;
    } catch (error) {
      console.error("update", error);
      return false;
    }
  });

  for (const name of ["manage", "print"]) {
    const contents = contentsOf(name);
    contents.on("did-fail-load", (_event, code, _text, _url, isMainFrame) => {
      const ABORTED = -3;
      if (isMainFrame && code !== ABORTED) {
        showLocal(name, "offline.html", { magnets: name === "manage" ? "1" : "0" });
      }
    });
    contents.on("will-navigate", (event) => {
      const provider = providerOf(event.url, appOrigin);
      if (provider) signIn.start(provider);
      else if (boothPath(event.url, appOrigin)) openBooth(event.url);
      else if (new URL(event.url).origin === appOrigin) return;
      else if (event.url.startsWith("https://")) openExternal(event.url);
      event.preventDefault();
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (boothPath(url, appOrigin)) openBooth(url);
      else if (stationPath(url, appOrigin)) {
        load("print", url);
        select("print");
      } else if (new URL(url).origin === appOrigin) {
        // A page beside the dashboard. It gets nothing from this app.
        return {
          action: "allow",
          overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: SAFE },
        };
      } else if (url.startsWith("https://")) openExternal(url);
      return { action: "deny" };
    });
  }
  contentsOf("manage").on("did-navigate", showTab);
  contentsOf("manage").on("did-navigate-in-page", showTab);
  contentsOf("print").on("did-navigate", (_event, url) => {
    const path = stationPath(url, appOrigin);
    if (path && path !== station) remember(path);
  });

  // The booth and the camera settings use the camera. Nothing else is given.
  const { session } = contentsOf("manage");
  session.setPermissionRequestHandler(async (_contents, permission, answer, { requestingUrl, mediaTypes }) => {
    const ours = URL.canParse(requestingUrl) && new URL(requestingUrl).origin === appOrigin;
    if (!ours || permission !== "media") return answer(ours && permission === "fullscreen");
    if (mediaTypes?.includes("audio")) return answer(false);
    answer(process.platform !== "darwin" || (await systemPreferences.askForMediaAccess("camera")));
  });

  async function signOut() {
    remember(null);
    boothWindow?.close();
    await session.clearStorageData();
    for (const name of ["manage", "print"]) goHome(name);
  }

  const showInPrint = (show) => () => {
    select("print");
    show();
  };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: t("אלתזוז", "Altazuz"),
        submenu: [
          { label: t("ניהול", "Manage"), accelerator: "CmdOrCtrl+1", click: () => openTab("manage") },
          { label: t("מגנטים", "Magnets"), accelerator: "CmdOrCtrl+2", click: () => openTab("magnets") },
          { label: t("הדפסה", "Printing"), accelerator: "CmdOrCtrl+3", click: () => openTab("print") },
          { type: "separator" },
          { label: t("הדפסה לאירוע אחר", "Print for another event"), click: showInPrint(showPicker) },
          {
            label: t("חיבור ההדפסה באמצעות קישור", "Connect printing with a link"),
            click: showInPrint(() => showLocal("print", "setup.html")),
          },
          { type: "separator" },
          { label: t("רענון", "Refresh"), accelerator: "F5", click: () => contentsOf(active).reload() },
          { label: t("מסך מלא", "Full screen"), role: "togglefullscreen" },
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
    await showLocal("tabs", "tabs.html");
    newVersion = (await updates?.check()) ?? null;
    if (window.isDestroyed()) return;
    if (newVersion) showUpdate("manage");
    else {
      goHome("manage");
      // Photos that wait print without anybody opening the tab.
      if (station) goHome("print");
    }
    select("manage");
  }
  start();
  return { window, views, select, finishSignIn: signIn.finish };
}

function readState(file) {
  try {
    const { station, booth } = JSON.parse(readFileSync(file, "utf8"));
    return {
      station: /^\/print-station\/[\w-]+$/.test(station) ? station : null,
      booth: Number(booth) || 0,
    };
  } catch {
    // First launch, or a damaged file: the operator picks the event again.
    return { station: null, booth: 0 };
  }
}
