/* eslint-disable @typescript-eslint/no-require-imports -- sandboxed preloads must be CommonJS */
const { contextBridge, ipcRenderer } = require("electron");

if (location.protocol === "file:") {
  contextBridge.exposeInMainWorld("omypicSetup", {
    connect: (link) => ipcRenderer.invoke("setup:connect", link),
    retry: () => ipcRenderer.invoke("setup:retry"),
  });
} else {
  contextBridge.exposeInMainWorld("omypicDesktop", {
    listPrinters: () => ipcRenderer.invoke("printers:list"),
    print: (request) => ipcRenderer.invoke("print", request),
  });
}
