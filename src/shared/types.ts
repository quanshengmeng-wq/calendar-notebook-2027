export type ThemeMode = 'light' | 'dark' | 'system';
export type Language = 'zh' | 'en';
export type ViewName = 'year' | 'month' | 'week' | 'notebook' | 'search' | 'settings';
export type EventColor = 'blue' | 'sage' | 'clay' | 'sand';
export type PageTemplate = 'grid' | 'lined' | 'blank';

export interface AppSettings {
  weekStart: 0 | 1;
  showLunar: boolean;
  showJieQi: boolean;
  showFestivals: boolean;
  theme: ThemeMode;
  language: Language;
  lastView: ViewName;
  lastDate: string;
}

export interface CalendarEvent {
  id: number;
  date: string;
  title: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  notes: string;
  color: EventColor;
  reminderOffsetMinutes: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface EventInput {
  id?: number;
  date: string;
  title: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  notes: string;
  color: EventColor;
  reminderOffsetMinutes?: number | null;
}

export type RecycleKind = 'event' | 'page' | 'dayNote' | 'weekNote';

export interface RecycleItem {
  kind: RecycleKind;
  key: string;
  title: string;
  preview: string;
  deletedAt: string;
}

export interface SyncConfigureInput {
  url: string;
  anonKey: string;
  accessToken: string;
  userId: string;
  workspaceId: string;
}

export interface SyncStatus {
  configured: boolean;
  syncing: boolean;
  lastSyncedAt: string;
  pending: number;
  error: string;
  conflicts: number;
  /** Increases whenever a sync pull/push changed local data so the renderer can reload. */
  revision: number;
}

export interface DayNote {
  date: string;
  content: string;
  updatedAt: string;
}

export interface WeekNote {
  weekKey: string;
  content: string;
  updatedAt: string;
}

export interface NotebookPage {
  id: number;
  title: string;
  content: string;
  template: PageTemplate;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PageInput {
  title: string;
  content: string;
  template: PageTemplate;
  tags: string[];
}

export type HolidayType = 'holiday' | 'workday';

export interface HolidayDay {
  date: string;
  name: string;
  type: HolidayType;
  note?: string;
}

export interface HolidayYearData {
  year: number;
  version: string;
  source: string;
  sourceUrl: string;
  updatedAt: string;
  holidays: HolidayDay[];
}

export interface HolidayDataset extends HolidayYearData {
  /** Additional year datasets imported beyond the bundled primary year. */
  extraYears?: HolidayYearData[];
}

export interface SnapshotInfo {
  name: string;
  size: number;
  createdAt: string;
}

export interface BootstrapData {
  settings: AppSettings;
  holidays: HolidayDataset;
  events: CalendarEvent[];
  dayNotes: DayNote[];
  weekNotes: WeekNote[];
  pages: NotebookPage[];
  snapshots: SnapshotInfo[];
  recycle: RecycleItem[];
  dataDir: string;
}

export type SearchKind = 'page' | 'event' | 'dayNote' | 'weekNote';

export interface SearchResult {
  kind: SearchKind;
  id: string;
  title: string;
  snippet: string;
  date?: string;
  pageId?: number;
}

export interface PrintScope {
  kind: 'year' | 'month' | 'page' | 'allPages';
  year?: number;
  month?: number;
  pageId?: number;
}

export interface ExportPdfOptions {
  defaultFileName: string;
}

export interface ExportPdfResult {
  saved: boolean;
  path?: string;
  error?: string;
}

export interface WindowApi {
  bootstrap(): Promise<BootstrapData>;
  getSnapshots(): Promise<SnapshotInfo[]>;
  setSetting(key: string, value: string): Promise<AppSettings>;
  saveEvent(input: EventInput): Promise<CalendarEvent>;
  deleteEvent(id: number): Promise<boolean>;
  saveDayNote(date: string, content: string): Promise<DayNote>;
  saveWeekNote(weekKey: string, content: string): Promise<WeekNote>;
  createPage(input?: Partial<PageInput>): Promise<NotebookPage>;
  updatePage(id: number, patch: Partial<PageInput>): Promise<NotebookPage>;
  deletePage(id: number): Promise<boolean>;
  search(query: string): Promise<SearchResult[]>;
  importHolidays(json: string): Promise<HolidayDataset>;
  resetHolidays(): Promise<HolidayDataset>;
  exportData(): Promise<string>;
  saveJsonFile(defaultFileName: string, content: string): Promise<{ saved: boolean; path?: string }>;
  openJsonFile(): Promise<{ canceled: boolean; content?: string; fileName?: string }>;
  importData(json: string): Promise<BootstrapData>;
  createSnapshot(): Promise<BootstrapData>;
  restoreSnapshot(name: string): Promise<BootstrapData>;
  openDataDir(): Promise<boolean>;
  openExternal(url: string): Promise<void>;
  exportPdf(options: ExportPdfOptions): Promise<ExportPdfResult>;
  print(): Promise<void>;
  getZoom(): Promise<number>;
  zoomIn(): Promise<number>;
  zoomOut(): Promise<number>;
  zoomReset(): Promise<number>;
  onZoomChanged(callback: (zoom: number) => void): () => void;
  getRecycle(): Promise<RecycleItem[]>;
  restoreRecycle(kind: RecycleKind, key: string): Promise<BootstrapData>;
  purgeRecycle(kind: RecycleKind, key: string): Promise<BootstrapData>;
  syncConfigure(input: SyncConfigureInput | null): Promise<SyncStatus>;
  syncRun(): Promise<SyncStatus>;
  syncStatus(): Promise<SyncStatus>;
  onSyncStatus(callback: (status: SyncStatus) => void): () => void;
  onSyncRequested(callback: () => void): () => void;
}
