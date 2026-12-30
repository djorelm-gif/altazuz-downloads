/* eslint-disable @typescript-eslint/no-require-imports -- sandboxed preloads must be CommonJS */
const { contextBridge, ipcRenderer } = require("electron");

if (location.protocol === "file:") {
  contextBridge.exposeInMainWorld("omypicSetup", {
    connect: (link) => ipcRenderer.invoke("setup:connect", link),
    selectTab: (name) => ipcRenderer.invoke("tabs:select", name),
    onTab: (show) => ipcRenderer.on("tabs:active", (_event, name) => show(name)),
    pick: () => ipcRenderer.invoke("setup:pick"),
    retry: () => ipcRenderer.invoke("setup:retry"),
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
  });
}
