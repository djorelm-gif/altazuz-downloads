/* eslint-disable @typescript-eslint/no-require-imports -- sandboxed preloads must be CommonJS */
const { contextBridge, ipcRenderer, webUtils } = require("electron");

/** Returns how to stop listening. */
const listen = (channel, tell) => {
  const heard = (_event, news) => tell(news);
  ipcRenderer.on(channel, heard);
  return () => ipcRenderer.off(channel, heard);
};

if (location.protocol === "file:") {
  contextBridge.exposeInMainWorld("omypicSetup", {
    connect: (link) => ipcRenderer.invoke("setup:connect", link),
    selectTab: (name) => ipcRenderer.invoke("tabs:select", name),
    onTab: (show) => ipcRenderer.on("tabs:active", (_event, name) => show(name)),
    pick: () => ipcRenderer.invoke("setup:pick"),
    retry: () => ipcRenderer.invoke("setup:retry"),
    magnets: () => ipcRenderer.invoke("setup:magnets"),
    update: () => ipcRenderer.invoke("update:install"),
    download: () => ipcRenderer.invoke("update:download"),
    later: () => ipcRenderer.invoke("update:later"),
    onProgress: (show) => ipcRenderer.on("update:progress", (_event, percent) => show(percent)),
  });
} else {
  contextBridge.exposeInMainWorld("omypicDesktop", {
    listPrinters: () => ipcRenderer.invoke("printers:list"),
    printerStates: () => ipcRenderer.invoke("printers:states"),
    print: (request) => ipcRenderer.invoke("print", request),
    openPrinterSettings: (name) => ipcRenderer.invoke("printers:settings", name),
    printerPapers: (name) => ipcRenderer.invoke("printers:papers", name),
    magnets: {
      cards: () => ipcRenderer.invoke("magnets:cards"),
      onCards: (tell) => listen("magnets:cards", tell),
      onProgress: (tell) => listen("magnets:progress", tell),
      look: (request) => ipcRenderer.invoke("magnets:look", request),
      copy: (request) => ipcRenderer.invoke("magnets:copy", request),
      folder: (request) => ipcRenderer.invoke("magnets:folder", request),
      add: ({ eventId, title, files }) =>
        ipcRenderer.invoke("magnets:add", { eventId, title, paths: files.map((file) => webUtils.getPathForFile(file)) }),
      list: (eventId) => ipcRenderer.invoke("magnets:list", { eventId }),
      read: (eventId, path) => ipcRenderer.invoke("magnets:read", { eventId, path }),
      openFolder: (eventId) => ipcRenderer.invoke("magnets:open", { eventId }),
      trash: (eventId) => ipcRenderer.invoke("magnets:trash", { eventId }),
    },
  });
}
