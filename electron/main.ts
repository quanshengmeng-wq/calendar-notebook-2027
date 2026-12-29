import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, Menu, dialog, ipcMain, shell } from 'electron';
import type { EventInput, ExportPdfOptions, PageInput } from '../src/shared/types';
import { DatabaseService } from './database';
import { bundledHolidaysPath, readHolidayFile } from './holidays';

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

function dataDirectory(): string {
  if (process.env.CALENDAR_NOTEBOOK_DATA_DIR) return path.resolve(process.env.CALENDAR_NOTEBOOK_DATA_DIR);
  return path.join(app.getPath('appData'), 'CalendarNotebook2027');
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
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1180,
    minHeight: 760,
    show: false,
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

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const isDev = devUrl && url.startsWith(devUrl);
    const isFile = url.startsWith('file://');
    if (!isDev && !isFile) event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpc(): void {
  ipcMain.handle('app:bootstrap', () => database.bootstrap());
  ipcMain.handle('snapshots:get', () => database.listSnapshots());
  ipcMain.handle('settings:set', (_e, key: string, value: string) => database.setSetting(key, value));

  ipcMain.handle('events:save', (_e, input: EventInput) => database.saveEvent(input));
  ipcMain.handle('events:delete', (_e, id: number) => database.deleteEvent(id));
  ipcMain.handle('dayNote:save', (_e, date: string, content: string) => database.saveDayNote(date, content));
  ipcMain.handle('weekNote:save', (_e, weekKey: string, content: string) => database.saveWeekNote(weekKey, content));

  ipcMain.handle('pages:create', (_e, input?: Partial<PageInput>) => database.createPage(input ?? {}));
  ipcMain.handle('pages:update', (_e, id: number, patch: Partial<PageInput>) => database.updatePage(id, patch));
  ipcMain.handle('pages:delete', (_e, id: number) => database.deletePage(id));
  ipcMain.handle('search', (_e, query: string) => database.search(query));

  ipcMain.handle('holidays:import', (_e, json: string) => database.importHolidays(json));
  ipcMain.handle('holidays:reset', () => database.resetHolidays());

  ipcMain.handle('data:export', () => database.exportData());
  ipcMain.handle('data:import', (_e, json: string) => database.importData(json));
  ipcMain.handle('snapshot:create', () => database.createSnapshotNow());
  ipcMain.handle('snapshot:restore', (_e, name: string) => database.restoreSnapshot(name));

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
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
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
    registerIpc();
    createWindow();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
