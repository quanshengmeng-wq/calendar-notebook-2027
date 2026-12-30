import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, nativeImage, screen, shell } from 'electron';
import type { EventInput, ExportPdfOptions, PageInput, RecycleKind, SyncConfigureInput, SyncStatus } from '../src/shared/types';
import { DatabaseService } from './database';
import { bundledHolidaysPath, readHolidayFile } from './holidays';
import { SyncService } from './sync';

process.on('uncaughtException', (err) => {
  console.error('[main] uncaughtException', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[main] unhandledRejection', err);
});

// Keep tests / portable runs fully self-contained: when a custom data directory
// is supplied, store Chromium's profile and the single-instance lock there too
// instead of touching %APPDATA%.
if (process.env.CALENDAR_NOTEBOOK_DATA_DIR) {
  const base = path.resolve(process.env.CALENDAR_NOTEBOOK_DATA_DIR);
  fs.mkdirSync(base, { recursive: true });
  app.setPath('userData', path.join(base, 'electron-profile'));
  app.setPath('sessionData', path.join(base, 'electron-profile'));
}

let mainWindow: BrowserWindow | null = null;
let database: DatabaseService;
let syncService: SyncService;
let tray: Tray | null = null;
let isQuitting = false;
let reminderTimer: NodeJS.Timeout | null = null;
let syncTimer: NodeJS.Timeout | null = null;
const firedReminders = new Set<string>();
let lastReminderCheck = 0;

// Window bounds are stored in DIPs and clamped to the current display's work
// area. On a 125%-150% scaled laptop panel a 1440x920 window would otherwise
// hang off the screen and the old 1180x760 minimum size blocked shrinking it.
const MIN_WINDOW_WIDTH = 820;
const MIN_WINDOW_HEIGHT = 480;
const ZOOM_MIN = 0.75;
const ZOOM_MAX = 1.75;
const ZOOM_STEP = 0.1;

interface SavedWindowState {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  maximized?: boolean;
  zoom?: number;
}

let currentZoom = 1;
let persistTimer: NodeJS.Timeout | null = null;

function dataDirectory(): string {
  if (process.env.CALENDAR_NOTEBOOK_DATA_DIR) return path.resolve(process.env.CALENDAR_NOTEBOOK_DATA_DIR);
  return path.join(app.getPath('appData'), 'CalendarNotebook2027');
}

function windowStatePath(): string {
  return path.join(dataDirectory(), 'window-state.json');
}

function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));
}

function readWindowState(): SavedWindowState {
  try {
    const raw = JSON.parse(fs.readFileSync(windowStatePath(), 'utf8')) as SavedWindowState;
    if (!raw || typeof raw !== 'object') return {};
    return raw;
  } catch {
    return {};
  }
}

function computeInitialBounds(saved: SavedWindowState): { bounds: Electron.Rectangle; minWidth: number; minHeight: number } {
  const primary = screen.getPrimaryDisplay();
  const waPrimary = primary.workArea;
  const desiredWidth = Number.isFinite(saved.width) ? Number(saved.width) : Math.min(1440, waPrimary.width - 32);
  const desiredHeight = Number.isFinite(saved.height) ? Number(saved.height) : Math.min(920, waPrimary.height - 32);
  let targetDisplay = primary;
  let x: number | undefined;
  let y: number | undefined;

  if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    const savedRect = {
      x: Number(saved.x),
      y: Number(saved.y),
      width: Math.max(1, desiredWidth ?? 0),
      height: Math.max(1, desiredHeight ?? 0),
    };
    const display = screen.getDisplayMatching(savedRect);
    const wa = display.workArea;
    const overlapW = Math.min(savedRect.x + savedRect.width, wa.x + wa.width) - Math.max(savedRect.x, wa.x);
    const overlapH = Math.min(savedRect.y + savedRect.height, wa.y + wa.height) - Math.max(savedRect.y, wa.y);
    // Only reuse a saved position if enough of the window is still visible on
    // a connected display (monitors may have been unplugged since last run).
    if (overlapW >= 120 && overlapH >= 80) {
      targetDisplay = display;
      x = savedRect.x;
      y = savedRect.y;
    }
  }

  const wa = targetDisplay.workArea;
  const minWidth = Math.min(MIN_WINDOW_WIDTH, wa.width);
  const minHeight = Math.min(MIN_WINDOW_HEIGHT, wa.height);
  const width = Math.min(wa.width, Math.max(minWidth, desiredWidth ?? minWidth));
  const height = Math.min(wa.height, Math.max(minHeight, desiredHeight ?? minHeight));

  if (x === undefined || y === undefined) {
    x = wa.x + Math.round((wa.width - width) / 2);
    y = wa.y + Math.round((wa.height - height) / 2);
  } else {
    x = Math.min(Math.max(x, wa.x), wa.x + wa.width - width);
    y = Math.min(Math.max(y, wa.y), wa.y + wa.height - height);
  }

  return { bounds: { x, y, width, height }, minWidth, minHeight };
}

function persistWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const normal = mainWindow.getNormalBounds();
  const state: SavedWindowState = {
    x: normal.x,
    y: normal.y,
    width: normal.width,
    height: normal.height,
    maximized: mainWindow.isMaximized(),
    zoom: currentZoom,
  };
  try {
    fs.mkdirSync(dataDirectory(), { recursive: true });
    fs.writeFileSync(windowStatePath(), JSON.stringify(state), 'utf8');
  } catch (err) {
    console.warn('[main] failed to save window state', err);
  }
}

function schedulePersistWindowState(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistWindowState();
  }, 350);
}

function applyZoom(factor: number): number {
  currentZoom = clampZoom(factor);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.setZoomFactor(currentZoom);
    mainWindow.webContents.send('zoom:changed', currentZoom);
  }
  schedulePersistWindowState();
  return currentZoom;
}

function changeZoom(delta: number): number {
  return applyZoom(currentZoom + delta);
}

function ensureWindowFitsDisplay(): void {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized() || mainWindow.isFullScreen()) return;
  const b = mainWindow.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const width = Math.min(b.width, wa.width);
  const height = Math.min(b.height, wa.height);
  const x = Math.min(Math.max(b.x, wa.x), wa.x + wa.width - width);
  const y = Math.min(Math.max(b.y, wa.y), wa.y + wa.height - height);
  if (x !== b.x || y !== b.y || width !== b.width || height !== b.height) {
    mainWindow.setBounds({ x, y, width, height });
  }
}

function resolveWasm(): string {
  if (app.isPackaged) return path.join(process.resourcesPath, 'sql-wasm.wasm');
  return path.join(app.getAppPath(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
}

function resolveIcon(): string | undefined {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'icon.ico')]
    : [path.join(app.getAppPath(), 'build', 'icon.ico'), path.join(app.getAppPath(), 'build', 'icon.png')];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow(): void {
  const saved = readWindowState();
  const { bounds, minWidth, minHeight } = computeInitialBounds(saved);
  currentZoom = clampZoom(saved.zoom ?? 1);

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth,
    minHeight,
    show: false,
    frame: true,
    thickFrame: true,
    resizable: true,
    maximizable: true,
    minimizable: true,
    fullscreenable: true,
    title: '2027 日历记事本',
    backgroundColor: '#F4F0EA',
    icon: resolveIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  const win = mainWindow;
  win.once('ready-to-show', () => {
    win.webContents.setZoomFactor(currentZoom);
    win.show();
    if (saved.maximized) win.maximize();
    win.webContents.send('zoom:changed', currentZoom);
  });

  win.webContents.on('did-finish-load', () => {
    win.webContents.setZoomFactor(currentZoom);
    win.webContents.send('zoom:changed', currentZoom);
  });

  // Keyboard zoom (Ctrl/⌘ + = / - / 0). The app has no native menu, so these
  // shortcuts have to be registered explicitly.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.alt || !(input.control || input.meta)) return;
    const key = String(input.key || '').toLowerCase();
    const code = String(input.code || '');
    if (key === '=' || key === '+' || code === 'Equal' || code === 'NumpadAdd') {
      event.preventDefault();
      changeZoom(ZOOM_STEP);
    } else if (key === '-' || key === '_' || code === 'Minus' || code === 'NumpadSubtract') {
      event.preventDefault();
      changeZoom(-ZOOM_STEP);
    } else if (key === '0' || code === 'Digit0' || code === 'Numpad0') {
      event.preventDefault();
      applyZoom(1);
    }
  });

  // Trackpad pinch / Ctrl + mouse wheel.
  win.webContents.on('zoom-changed', (event, direction) => {
    event.preventDefault();
    if (direction === 'in') changeZoom(ZOOM_STEP);
    else if (direction === 'out') changeZoom(-ZOOM_STEP);
  });

  win.on('resize', schedulePersistWindowState);
  win.on('move', schedulePersistWindowState);
  win.on('maximize', schedulePersistWindowState);
  win.on('unmaximize', schedulePersistWindowState);
  win.on('restore', schedulePersistWindowState);
  win.on('close', (event) => {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    persistWindowState();
    if (!isQuitting) {
      // Keep running in the tray so reminders still fire.
      event.preventDefault();
      win.hide();
    }
  });

  win.on('focus', () => {
    if (syncService) syncService.schedule(150);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const isDev = devUrl && url.startsWith(devUrl);
    const isFile = url.startsWith('file://');
    if (!isDev && !isFile) event.preventDefault();
  });

  win.on('closed', () => {
    mainWindow = null;
  });
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray(): void {
  if (tray) return;
  try {
    const iconPath = resolveIcon();
    const image = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
    tray = new Tray(image);
    tray.setToolTip('2027 日历记事本');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '打开日历记事本', click: () => showMainWindow() },
        { type: 'separator' },
        {
          label: '退出',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]),
    );
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
  } catch (err) {
    console.warn('[main] tray unavailable', err);
  }
}

function reminderKey(event: { id: number; updatedAt: string; reminderOffsetMinutes: number | null }): string {
  return `${event.id}:${event.updatedAt}:${event.reminderOffsetMinutes}`;
}

function checkReminders(): void {
  if (!database) return;
  const now = new Date();
  const nowMs = now.getTime();
  if (lastReminderCheck === 0) lastReminderCheck = nowMs - 60000;
  const windowStart = lastReminderCheck;
  lastReminderCheck = nowMs;
  let events;
  try {
    events = database.listEvents();
  } catch {
    return;
  }
  for (const ev of events) {
    if (ev.reminderOffsetMinutes === null || ev.reminderOffsetMinutes === undefined) continue;
    const time = ev.allDay ? '09:00' : ev.startTime || '09:00';
    const base = new Date(`${ev.date}T${time}:00`);
    const trigger = base.getTime() - ev.reminderOffsetMinutes * 60 * 1000;
    // Fire when the trigger falls in the interval since the previous check.
    if (trigger > windowStart && trigger <= nowMs && nowMs - trigger < 5 * 60 * 1000) {
      const key = reminderKey(ev);
      if (firedReminders.has(key)) continue;
      firedReminders.add(key);
      if (Notification.isSupported()) {
        const when = `${ev.date} ${ev.allDay ? '全天' : ev.startTime || ''}`.trim();
        const notice = new Notification({
          title: `日程提醒 · ${ev.title}`,
          body: `${when}${ev.notes ? `\n${ev.notes.slice(0, 120)}` : ''}`,
        });
        notice.on('click', () => showMainWindow());
        notice.show();
      }
    }
  }
}

function broadcastSyncStatus(status: SyncStatus): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('sync:status', status);
  }
}

function registerIpc(): void {
  ipcMain.handle('app:bootstrap', () => database.bootstrap());
  ipcMain.handle('snapshots:get', () => database.listSnapshots());
  ipcMain.handle('settings:set', (_e, key: string, value: string) => {
    const result = database.setSetting(key, value);
    syncService.schedule();
    return result;
  });

  ipcMain.handle('zoom:get', () => currentZoom);
  ipcMain.handle('zoom:in', () => changeZoom(ZOOM_STEP));
  ipcMain.handle('zoom:out', () => changeZoom(-ZOOM_STEP));
  ipcMain.handle('zoom:reset', () => applyZoom(1));

  ipcMain.handle('events:save', (_e, input: EventInput) => {
    const result = database.saveEvent(input);
    syncService.schedule();
    return result;
  });
  ipcMain.handle('events:delete', (_e, id: number) => {
    const result = database.deleteEvent(id);
    syncService.schedule();
    return result;
  });
  ipcMain.handle('dayNote:save', (_e, date: string, content: string) => {
    const result = database.saveDayNote(date, content);
    syncService.schedule();
    return result;
  });
  ipcMain.handle('weekNote:save', (_e, weekKey: string, content: string) => {
    const result = database.saveWeekNote(weekKey, content);
    syncService.schedule();
    return result;
  });

  ipcMain.handle('pages:create', (_e, input?: Partial<PageInput>) => {
    const result = database.createPage(input ?? {});
    syncService.schedule();
    return result;
  });
  ipcMain.handle('pages:update', (_e, id: number, patch: Partial<PageInput>) => {
    const result = database.updatePage(id, patch);
    syncService.schedule();
    return result;
  });
  ipcMain.handle('pages:delete', (_e, id: number) => {
    const result = database.deletePage(id);
    syncService.schedule();
    return result;
  });
  ipcMain.handle('search', (_e, query: string) => database.search(query));

  ipcMain.handle('holidays:import', (_e, json: string) => {
    const result = database.importHolidays(json);
    syncService.schedule();
    return result;
  });
  ipcMain.handle('holidays:reset', () => {
    const result = database.resetHolidays();
    syncService.schedule();
    return result;
  });

  ipcMain.handle('data:export', () => database.exportData());
  ipcMain.handle('data:import', (_e, json: string) => {
    const result = database.importData(json);
    syncService.schedule();
    return result;
  });
  ipcMain.handle('snapshot:create', () => database.createSnapshotNow());
  ipcMain.handle('snapshot:restore', (_e, name: string) => {
    const result = database.restoreSnapshot(name);
    syncService.schedule();
    return result;
  });

  ipcMain.handle('recycle:get', () => database.getRecycle());
  ipcMain.handle('recycle:restore', (_e, kind: RecycleKind, key: string) => {
    const result = database.restoreRecycle(kind, key);
    syncService.schedule();
    return result;
  });
  ipcMain.handle('recycle:purge', (_e, kind: RecycleKind, key: string) => {
    const result = database.purgeRecycle(kind, key);
    syncService.schedule();
    return result;
  });

  ipcMain.handle('sync:configure', (_e, input: SyncConfigureInput | null) => syncService.configure(input));
  ipcMain.handle('sync:run', () => syncService.run());
  ipcMain.handle('sync:status', () => syncService.getStatus());

  ipcMain.handle('data:openDir', async () => {
    const err = await shell.openPath(database.getDataDir());
    return err === '';
  });

  ipcMain.handle('external:open', async (_e, url: string) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) throw new Error('仅支持打开 http(s) 链接');
    await shell.openExternal(url);
  });

  ipcMain.handle('file:saveJson', async (_e, defaultFileName: string, content: string) => {
    const win = mainWindow;
    if (!win) return { saved: false };
    const safeName = String(defaultFileName || 'export.json').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: '保存 JSON',
      defaultPath: path.join(app.getPath('documents'), safeName),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { saved: false };
    fs.writeFileSync(filePath, String(content ?? ''), 'utf8');
    return { saved: true, path: filePath };
  });

  ipcMain.handle('file:openJson', async () => {
    const win = mainWindow;
    if (!win) return { canceled: true };
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: '选择 JSON 文件',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || filePaths.length === 0) return { canceled: true };
    const content = fs.readFileSync(filePaths[0], 'utf8');
    return { canceled: false, content, fileName: path.basename(filePaths[0]) };
  });

  ipcMain.handle('pdf:export', async (_e, options: ExportPdfOptions) => {
    const win = mainWindow;
    if (!win) return { saved: false, error: '窗口不可用' };
    const safeName = String(options?.defaultFileName || 'calendar-notebook-2027.pdf').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: '导出 PDF',
      defaultPath: path.join(app.getPath('documents'), safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return { saved: false };
    try {
      const pdf = await win.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        preferCSSPageSize: true,
      });
      fs.writeFileSync(filePath, pdf);
      return { saved: true, path: filePath };
    } catch (err) {
      return { saved: false, error: (err as Error).message };
    }
  });

  ipcMain.handle('app:print', async () => {
    const win = mainWindow;
    if (!win) throw new Error('窗口不可用');
    await new Promise<void>((resolve, reject) => {
      win.webContents.print({ silent: false, printBackground: true }, (success, failureReason) => {
        if (success) resolve();
        else reject(new Error(failureReason || '打印已取消'));
      });
    });
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.personal.calendarnotebook2027');
    Menu.setApplicationMenu(null);
    try {
      const holidays = readHolidayFile(bundledHolidaysPath(process.resourcesPath, app.getAppPath()));
      database = new DatabaseService(dataDirectory(), resolveWasm(), holidays);
      await database.init();
    } catch (err) {
      console.error('[main] init failed', err);
      dialog.showErrorBox('启动失败', `无法初始化日历数据：\n${(err as Error).message}`);
      app.quit();
      return;
    }
    syncService = new SyncService(database, broadcastSyncStatus);
    syncService.restore();
    registerIpc();
    createWindow();
    createTray();
    screen.on('display-metrics-changed', ensureWindowFitsDisplay);
    screen.on('display-removed', ensureWindowFitsDisplay);

    reminderTimer = setInterval(checkReminders, 30_000);
    checkReminders();
    syncTimer = setInterval(() => {
      if (syncService.isConfigured()) syncService.schedule(0);
    }, 60_000);
  });

  app.on('activate', () => {
    showMainWindow();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (reminderTimer) clearInterval(reminderTimer);
    if (syncTimer) clearInterval(syncTimer);
    if (persistTimer) clearTimeout(persistTimer);
  });

  app.on('window-all-closed', () => {
    // The tray keeps the app alive so reminders and sync continue in the background.
    if (process.platform !== 'win32' && process.platform !== 'darwin') app.quit();
  });
}
