import { contextBridge, ipcRenderer } from 'electron';
import type {
  EventInput,
  ExportPdfOptions,
  PageInput,
  RecycleKind,
  SyncConfigureInput,
  SyncStatus,
  WindowApi,
} from '../src/shared/types';

const api: WindowApi = {
  bootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  getSnapshots: () => ipcRenderer.invoke('snapshots:get'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
  saveEvent: (input: EventInput) => ipcRenderer.invoke('events:save', input),
  deleteEvent: (id: number) => ipcRenderer.invoke('events:delete', id),
  saveDayNote: (date, content) => ipcRenderer.invoke('dayNote:save', date, content),
  saveWeekNote: (weekKey, content) => ipcRenderer.invoke('weekNote:save', weekKey, content),
  createPage: (input?: Partial<PageInput>) => ipcRenderer.invoke('pages:create', input ?? {}),
  updatePage: (id, patch) => ipcRenderer.invoke('pages:update', id, patch),
  deletePage: (id) => ipcRenderer.invoke('pages:delete', id),
  search: (query) => ipcRenderer.invoke('search', query),
  importHolidays: (json) => ipcRenderer.invoke('holidays:import', json),
  resetHolidays: () => ipcRenderer.invoke('holidays:reset'),
  exportData: () => ipcRenderer.invoke('data:export'),
  saveJsonFile: (defaultFileName, content) => ipcRenderer.invoke('file:saveJson', defaultFileName, content),
  openJsonFile: () => ipcRenderer.invoke('file:openJson'),
  importData: (json) => ipcRenderer.invoke('data:import', json),
  createSnapshot: () => ipcRenderer.invoke('snapshot:create'),
  restoreSnapshot: (name) => ipcRenderer.invoke('snapshot:restore', name),
  openDataDir: () => ipcRenderer.invoke('data:openDir'),
  openExternal: (url) => ipcRenderer.invoke('external:open', url),
  exportPdf: (options: ExportPdfOptions) => ipcRenderer.invoke('pdf:export', options),
  print: () => ipcRenderer.invoke('app:print'),
  getZoom: () => ipcRenderer.invoke('zoom:get'),
  zoomIn: () => ipcRenderer.invoke('zoom:in'),
  zoomOut: () => ipcRenderer.invoke('zoom:out'),
  zoomReset: () => ipcRenderer.invoke('zoom:reset'),
  onZoomChanged: (callback: (zoom: number) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, zoom: number) => callback(zoom);
    ipcRenderer.on('zoom:changed', listener);
    return () => ipcRenderer.removeListener('zoom:changed', listener);
  },
  getRecycle: () => ipcRenderer.invoke('recycle:get'),
  restoreRecycle: (kind: RecycleKind, key: string) => ipcRenderer.invoke('recycle:restore', kind, key),
  purgeRecycle: (kind: RecycleKind, key: string) => ipcRenderer.invoke('recycle:purge', kind, key),
  syncConfigure: (input: SyncConfigureInput | null) => ipcRenderer.invoke('sync:configure', input),
  syncRun: () => ipcRenderer.invoke('sync:run'),
  syncStatus: () => ipcRenderer.invoke('sync:status'),
  onSyncStatus: (callback: (status: SyncStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: SyncStatus) => callback(status);
    ipcRenderer.on('sync:status', listener);
    return () => ipcRenderer.removeListener('sync:status', listener);
  },
  onSyncRequested: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('sync:requested', listener);
    return () => ipcRenderer.removeListener('sync:requested', listener);
  },
};

contextBridge.exposeInMainWorld('api', api);
