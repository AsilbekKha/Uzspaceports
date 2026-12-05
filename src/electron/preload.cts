import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("landwatch", {
  selectDataFolder: () => ipcRenderer.invoke("landwatch:select-data"),
  exportFiles: () => ipcRenderer.invoke("landwatch:export"),
  openExportFolder: () => ipcRenderer.invoke("landwatch:open-export"),
});
