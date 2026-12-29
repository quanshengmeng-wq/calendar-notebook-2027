import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlJsStatic, type BindParams } from 'sql.js';
import type {
  AppSettings,
  BootstrapData,
  CalendarEvent,
  DayNote,
  EventColor,
  EventInput,
  HolidayDataset,
  Language,
  NotebookPage,
  PageInput,
  PageTemplate,
  SearchResult,
  SnapshotInfo,
  ThemeMode,
  ViewName,
  WeekNote,
} from '../src/shared/types';
import { validateHolidayDataset, isValidYmd } from './holidays';

export const DEFAULT_SETTINGS: AppSettings = {
  weekStart: 1,
  showLunar: true,
  showJieQi: true,
  showFestivals: true,
  theme: 'light',
  language: 'zh',
  lastView: 'month',
  lastDate: '',
};

const VIEW_NAMES: ViewName[] = ['year', 'month', 'week', 'notebook', 'search', 'settings'];
const THEMES: ThemeMode[] = ['light', 'dark', 'system'];
const LANGUAGES: Language[] = ['zh', 'en'];
const EVENT_COLORS: EventColor[] = ['blue', 'sage', 'clay', 'sand'];
const TEMPLATES: PageTemplate[] = ['grid', 'lined', 'blank'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SNAPSHOT_RE = /^calendar-[0-9A-Za-z-]+\.db$/;
const MAX_SNAPSHOTS = 7;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 1,
  start_time TEXT,
  end_time TEXT,
  notes TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'blue',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_date ON events(date);
CREATE TABLE IF NOT EXISTS day_notes (
  date TEXT PRIMARY KEY,
  content TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS week_notes (
  week_key TEXT PRIMARY KEY,
  content TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  template TEXT NOT NULL DEFAULT 'grid',
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

function nowIso(): string {
  return new Date().toISOString();
}

function stampForFile(date = new Date()): string {
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}-${p(date.getMilliseconds(), 3)}`;
}

function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const out: string[] = [];
  for (const item of tags) {
    if (typeof item !== 'string') continue;
    const t = item.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

function makeSnippet(text: string, query: string): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const index = clean.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return clean.length > 90 ? clean.slice(0, 90) + '…' : clean;
  const start = Math.max(0, index - 30);
  const end = Math.min(clean.length, index + query.length + 55);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export class DatabaseService {
  private SQL!: SqlJsStatic;
  private db!: Database;
  private readonly dbPath: string;
  private readonly snapshotsDir: string;

  constructor(
    private readonly dataDir: string,
    private readonly wasmPath: string,
    private readonly bundledHolidays: HolidayDataset,
  ) {
    this.dbPath = path.join(this.dataDir, 'calendar.db');
    this.snapshotsDir = path.join(this.dataDir, 'snapshots');
  }

  getDataDir(): string {
    return this.dataDir;
  }

  private async load(): Promise<void> {
    this.SQL = await initSqlJs({ locateFile: () => this.wasmPath });
    let buffer: Uint8Array | undefined;
    if (fs.existsSync(this.dbPath)) {
      buffer = new Uint8Array(fs.readFileSync(this.dbPath));
    }
    this.db = new this.SQL.Database(buffer);
    this.db.exec(SCHEMA);
    this.seedDefaults();
    this.persist();
  }

  async init(): Promise<void> {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.snapshotsDir, { recursive: true });
    await this.load();
    this.maybeSnapshot();
  }

  private seedDefaults(): void {
    const entries: Array<[string, string]> = [
      ['weekStart', String(DEFAULT_SETTINGS.weekStart)],
      ['showLunar', '1'],
      ['showJieQi', '1'],
      ['showFestivals', '1'],
      ['theme', DEFAULT_SETTINGS.theme],
      ['language', DEFAULT_SETTINGS.language],
      ['lastView', DEFAULT_SETTINGS.lastView],
      ['lastDate', DEFAULT_SETTINGS.lastDate],
    ];
    for (const [key, value] of entries) {
      this.db.run('INSERT OR IGNORE INTO settings(key, value) VALUES(?, ?)', [key, value]);
    }
    const existing = this.get<{ value: string }>("SELECT value FROM settings WHERE key = 'holidays'");
    let valid = false;
    if (existing?.value) {
      try {
        validateHolidayDataset(JSON.parse(existing.value));
        valid = true;
      } catch {
        valid = false;
      }
    }
    if (!valid) {
      this.db.run("INSERT INTO settings(key, value) VALUES('holidays', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [
        JSON.stringify(this.bundledHolidays),
      ]);
    }
  }

  private all<T>(sql: string, params: BindParams = []): T[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as T);
      return rows;
    } finally {
      stmt.free();
    }
  }

  private get<T>(sql: string, params: BindParams = []): T | undefined {
    return this.all<T>(sql, params)[0];
  }

  private run(sql: string, params: BindParams = []): void {
    this.db.run(sql, params);
  }

  private lastInsertId(): number {
    const row = this.get<{ id: number }>('SELECT last_insert_rowid() AS id');
    return Number(row?.id ?? 0);
  }

  private persist(): void {
    const data = this.db.export();
    const tmp = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(data));
    try {
      fs.renameSync(tmp, this.dbPath);
    } catch {
      fs.copyFileSync(tmp, this.dbPath);
      fs.rmSync(tmp, { force: true });
    }
  }

  private snapshotFiles(): Array<{ name: string; full: string; stat: fs.Stats }> {
    if (!fs.existsSync(this.snapshotsDir)) return [];
    return fs
      .readdirSync(this.snapshotsDir)
      .filter((name) => SNAPSHOT_RE.test(name) && name.endsWith('.db'))
      .map((name) => {
        const full = path.join(this.snapshotsDir, name);
        try {
          return { name, full, stat: fs.statSync(full) };
        } catch {
          return null;
        }
      })
      .filter((v): v is { name: string; full: string; stat: fs.Stats } => Boolean(v))
      .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs || b.name.localeCompare(a.name));
  }

  private pruneSnapshots(): void {
    const files = this.snapshotFiles();
    for (const old of files.slice(MAX_SNAPSHOTS)) {
      try {
        fs.rmSync(old.full, { force: true });
      } catch {
        // A locked old snapshot must not crash the app.
      }
    }
  }

  private writeSnapshot(prefix = 'auto'): SnapshotInfo {
    this.persist();
    const name = `calendar-${prefix}-${stampForFile()}.db`;
    const full = path.join(this.snapshotsDir, name);
    fs.copyFileSync(this.dbPath, full);
    this.pruneSnapshots();
    const stat = fs.statSync(full);
    return { name, size: stat.size, createdAt: stat.mtime.toISOString() };
  }

  private maybeSnapshot(force = false): void {
    const files = this.snapshotFiles();
    if (force || files.length === 0 || Date.now() - files[0].stat.mtimeMs > 5 * 60 * 1000) {
      try {
        this.writeSnapshot('auto');
      } catch {
        // Snapshot failure should not block saving user data.
      }
    }
  }

  listSnapshots(): SnapshotInfo[] {
    return this.snapshotFiles().map((f) => ({
      name: f.name,
      size: f.stat.size,
      createdAt: f.stat.mtime.toISOString(),
    }));
  }

  createSnapshotNow(): BootstrapData {
    this.writeSnapshot('manual');
    return this.bootstrap();
  }

  private readSettings(): AppSettings {
    const rows = this.all<{ key: string; value: string }>('SELECT key, value FROM settings');
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const view = map.lastView as ViewName;
    const theme = map.theme as ThemeMode;
    const language = map.language as Language;
    return {
      weekStart: map.weekStart === '0' ? 0 : 1,
      showLunar: map.showLunar !== '0',
      showJieQi: map.showJieQi !== '0',
      showFestivals: map.showFestivals !== '0',
      theme: THEMES.includes(theme) ? theme : 'light',
      language: LANGUAGES.includes(language) ? language : 'zh',
      lastView: VIEW_NAMES.includes(view) ? view : 'month',
      lastDate: DATE_RE.test(map.lastDate || '') && isValidYmd(map.lastDate) ? map.lastDate : '',
    };
  }

  getSettings(): AppSettings {
    return this.readSettings();
  }

  setSetting(key: string, value: string): AppSettings {
    switch (key) {
      case 'weekStart':
        if (value !== '0' && value !== '1') throw new Error('weekStart 必须为 0 或 1');
        break;
      case 'showLunar':
      case 'showJieQi':
      case 'showFestivals':
        if (value !== '0' && value !== '1') throw new Error(`${key} 必须为 0 或 1`);
        break;
      case 'theme':
        if (!THEMES.includes(value as ThemeMode)) throw new Error('未知主题');
        break;
      case 'language':
        if (!LANGUAGES.includes(value as Language)) throw new Error('未知语言');
        break;
      case 'lastView':
        if (!VIEW_NAMES.includes(value as ViewName)) throw new Error('未知视图');
        break;
      case 'lastDate':
        if (value !== '' && (!DATE_RE.test(value) || !isValidYmd(value))) throw new Error('lastDate 日期格式不正确');
        break;
      case 'holidays':
        throw new Error('请使用导入节假日接口更新数据');
      default:
        throw new Error(`未知设置项：${key}`);
    }
    this.run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
    this.persist();
    this.maybeSnapshot();
    return this.readSettings();
  }

  getHolidays(): HolidayDataset {
    const row = this.get<{ value: string }>("SELECT value FROM settings WHERE key = 'holidays'");
    if (!row?.value) return this.bundledHolidays;
    try {
      return validateHolidayDataset(JSON.parse(row.value));
    } catch {
      return this.bundledHolidays;
    }
  }

  private storeHolidays(dataset: HolidayDataset): HolidayDataset {
    const checked = validateHolidayDataset(dataset);
    this.run("INSERT INTO settings(key, value) VALUES('holidays', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [
      JSON.stringify(checked),
    ]);
    this.persist();
    this.maybeSnapshot();
    return checked;
  }

  importHolidays(json: string): HolidayDataset {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch (err) {
      throw new Error(`JSON 解析失败：${(err as Error).message}`);
    }
    return this.storeHolidays(validateHolidayDataset(parsed));
  }

  resetHolidays(): HolidayDataset {
    return this.storeHolidays(this.bundledHolidays);
  }

  private rowToEvent(row: Record<string, unknown>): CalendarEvent {
    return {
      id: Number(row.id),
      date: String(row.date),
      title: String(row.title),
      allDay: Number(row.all_day) !== 0,
      startTime: row.start_time ? String(row.start_time) : null,
      endTime: row.end_time ? String(row.end_time) : null,
      notes: String(row.notes ?? ''),
      color: EVENT_COLORS.includes(row.color as EventColor) ? (row.color as EventColor) : 'blue',
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  listEvents(): CalendarEvent[] {
    const rows = this.all<Record<string, unknown>>(
      'SELECT id, date, title, all_day, start_time, end_time, notes, color, created_at, updated_at FROM events ORDER BY date ASC, all_day DESC, COALESCE(start_time, \'\') ASC, id ASC',
    );
    return rows.map((r) => this.rowToEvent(r));
  }

  private getEvent(id: number): CalendarEvent | undefined {
    const row = this.get<Record<string, unknown>>(
      'SELECT id, date, title, all_day, start_time, end_time, notes, color, created_at, updated_at FROM events WHERE id = ?',
      [id],
    );
    return row ? this.rowToEvent(row) : undefined;
  }

  private validateEventFields(input: EventInput): void {
    if (!DATE_RE.test(input.date || '') || !isValidYmd(input.date)) throw new Error('日程日期不合法');
    if (!input.title || !input.title.trim()) throw new Error('日程标题不能为空');
    if (!EVENT_COLORS.includes(input.color)) throw new Error('日程颜色分类不合法');
    if (!input.allDay) {
      if (input.startTime && !TIME_RE.test(input.startTime)) throw new Error('开始时间格式不正确');
      if (input.endTime && !TIME_RE.test(input.endTime)) throw new Error('结束时间格式不正确');
      if (input.startTime && input.endTime && input.endTime < input.startTime) throw new Error('结束时间不能早于开始时间');
    }
  }

  saveEvent(input: EventInput): CalendarEvent {
    this.validateEventFields(input);
    const now = nowIso();
    const allDay = input.allDay ? 1 : 0;
    const start = input.allDay ? null : input.startTime || null;
    const end = input.allDay ? null : input.endTime || null;
    const title = input.title.trim();
    const notes = input.notes ?? '';
    if (input.id) {
      const existing = this.getEvent(input.id);
      if (!existing) throw new Error('要修改的日程不存在');
      this.run(
        'UPDATE events SET date = ?, title = ?, all_day = ?, start_time = ?, end_time = ?, notes = ?, color = ?, updated_at = ? WHERE id = ?',
        [input.date, title, allDay, start, end, notes, input.color, now, input.id],
      );
      this.persist();
      this.maybeSnapshot();
      const updated = this.getEvent(input.id);
      if (!updated) throw new Error('日程保存失败');
      return updated;
    }
    this.run(
      'INSERT INTO events(date, title, all_day, start_time, end_time, notes, color, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [input.date, title, allDay, start, end, notes, input.color, now, now],
    );
    const id = this.lastInsertId();
    this.persist();
    this.maybeSnapshot();
    const created = this.getEvent(id);
    if (!created) throw new Error('日程保存失败');
    return created;
  }

  deleteEvent(id: number): boolean {
    this.run('DELETE FROM events WHERE id = ?', [id]);
    const changed = this.db.getRowsModified() > 0;
    if (changed) {
      this.persist();
      this.maybeSnapshot();
    }
    return changed;
  }

  listDayNotes(): DayNote[] {
    return this.all<DayNote>('SELECT date, content, updated_at AS updatedAt FROM day_notes ORDER BY date ASC');
  }

  saveDayNote(date: string, content: string): DayNote {
    if (!DATE_RE.test(date) || !isValidYmd(date)) throw new Error('备注日期不合法');
    const updatedAt = nowIso();
    this.run(
      'INSERT INTO day_notes(date, content, updated_at) VALUES(?, ?, ?) ON CONFLICT(date) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at',
      [date, content ?? '', updatedAt],
    );
    this.persist();
    this.maybeSnapshot();
    return { date, content: content ?? '', updatedAt };
  }

  listWeekNotes(): WeekNote[] {
    return this.all<WeekNote>('SELECT week_key AS weekKey, content, updated_at AS updatedAt FROM week_notes ORDER BY week_key ASC');
  }

  saveWeekNote(weekKey: string, content: string): WeekNote {
    if (!DATE_RE.test(weekKey) || !isValidYmd(weekKey)) throw new Error('周备注键不合法');
    const updatedAt = nowIso();
    this.run(
      'INSERT INTO week_notes(week_key, content, updated_at) VALUES(?, ?, ?) ON CONFLICT(week_key) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at',
      [weekKey, content ?? '', updatedAt],
    );
    this.persist();
    this.maybeSnapshot();
    return { weekKey, content: content ?? '', updatedAt };
  }

  private rowToPage(row: Record<string, unknown>): NotebookPage {
    let tags: string[] = [];
    try {
      tags = normalizeTags(JSON.parse(String(row.tags ?? '[]')));
    } catch {
      tags = [];
    }
    return {
      id: Number(row.id),
      title: String(row.title ?? ''),
      content: String(row.content ?? ''),
      template: TEMPLATES.includes(row.template as PageTemplate) ? (row.template as PageTemplate) : 'grid',
      tags,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  listPages(): NotebookPage[] {
    const rows = this.all<Record<string, unknown>>(
      'SELECT id, title, content, template, tags, created_at, updated_at FROM pages ORDER BY updated_at DESC, id DESC',
    );
    return rows.map((r) => this.rowToPage(r));
  }

  private getPage(id: number): NotebookPage | undefined {
    const row = this.get<Record<string, unknown>>(
      'SELECT id, title, content, template, tags, created_at, updated_at FROM pages WHERE id = ?',
      [id],
    );
    return row ? this.rowToPage(row) : undefined;
  }

  createPage(input: Partial<PageInput> = {}): NotebookPage {
    const template = TEMPLATES.includes(input.template as PageTemplate) ? (input.template as PageTemplate) : 'grid';
    const title = (input.title ?? '').trim();
    const content = input.content ?? '';
    const tags = normalizeTags(input.tags);
    const now = nowIso();
    this.run(
      'INSERT INTO pages(title, content, template, tags, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?)',
      [title, content, template, JSON.stringify(tags), now, now],
    );
    const id = this.lastInsertId();
    this.persist();
    this.maybeSnapshot();
    const page = this.getPage(id);
    if (!page) throw new Error('笔记创建失败');
    return page;
  }

  updatePage(id: number, patch: Partial<PageInput>): NotebookPage {
    const existing = this.getPage(id);
    if (!existing) throw new Error('笔记不存在');
    const template = patch.template !== undefined && TEMPLATES.includes(patch.template) ? patch.template : existing.template;
    const title = patch.title !== undefined ? patch.title.trim() : existing.title;
    const content = patch.content !== undefined ? patch.content : existing.content;
    const tags = patch.tags !== undefined ? normalizeTags(patch.tags) : existing.tags;
    const now = nowIso();
    this.run(
      'UPDATE pages SET title = ?, content = ?, template = ?, tags = ?, updated_at = ? WHERE id = ?',
      [title, content, template, JSON.stringify(tags), now, id],
    );
    this.persist();
    this.maybeSnapshot();
    const updated = this.getPage(id);
    if (!updated) throw new Error('笔记保存失败');
    return updated;
  }

  deletePage(id: number): boolean {
    this.run('DELETE FROM pages WHERE id = ?', [id]);
    const changed = this.db.getRowsModified() > 0;
    if (changed) {
      this.persist();
      this.maybeSnapshot();
    }
    return changed;
  }

  search(query: string): SearchResult[] {
    const q = (query || '').trim();
    if (!q) return [];
    const like = `%${escapeLike(q)}%`;
    const results: SearchResult[] = [];

    const pages = this.all<Record<string, unknown>>(
      "SELECT id, title, content, tags, updated_at FROM pages WHERE title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT 50",
      [like, like, like],
    );
    for (const p of pages) {
      const title = String(p.title || '').trim();
      results.push({
        kind: 'page',
        id: `page-${p.id}`,
        title: title || '未命名笔记',
        snippet: makeSnippet(String(p.content || '') || String(p.tags || ''), q),
        pageId: Number(p.id),
      });
    }

    const events = this.all<Record<string, unknown>>(
      "SELECT id, date, title, notes FROM events WHERE title LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\' ORDER BY date DESC, id DESC LIMIT 50",
      [like, like],
    );
    for (const e of events) {
      results.push({
        kind: 'event',
        id: `event-${e.id}`,
        title: String(e.title || ''),
        snippet: makeSnippet(String(e.notes || '') || String(e.title || ''), q),
        date: String(e.date || ''),
      });
    }

    const dayNotes = this.all<Record<string, unknown>>(
      "SELECT date, content FROM day_notes WHERE content LIKE ? ESCAPE '\\' ORDER BY date DESC LIMIT 50",
      [like],
    );
    for (const n of dayNotes) {
      results.push({
        kind: 'dayNote',
        id: `day-${n.date}`,
        title: String(n.date),
        snippet: makeSnippet(String(n.content || ''), q),
        date: String(n.date),
      });
    }

    const weekNotes = this.all<Record<string, unknown>>(
      "SELECT week_key, content FROM week_notes WHERE content LIKE ? ESCAPE '\\' ORDER BY week_key DESC LIMIT 50",
      [like],
    );
    for (const n of weekNotes) {
      results.push({
        kind: 'weekNote',
        id: `week-${n.week_key}`,
        title: `${n.week_key} 起的一周`,
        snippet: makeSnippet(String(n.content || ''), q),
        date: String(n.week_key),
      });
    }

    return results.slice(0, 120);
  }

  exportData(): string {
    return JSON.stringify(
      {
        format: 'calendar-notebook-2027-export',
        version: 1,
        exportedAt: nowIso(),
        settings: this.readSettings(),
        holidays: this.getHolidays(),
        events: this.listEvents(),
        dayNotes: this.listDayNotes(),
        weekNotes: this.listWeekNotes(),
        pages: this.listPages(),
      },
      null,
      2,
    );
  }

  importData(raw: string): BootstrapData {
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new Error(`JSON 解析失败：${(err as Error).message}`);
    }
    if (!parsed || parsed.format !== 'calendar-notebook-2027-export') {
      throw new Error('不是本应用导出的 JSON 备份文件');
    }
    if (!parsed.settings || typeof parsed.settings !== 'object') throw new Error('备份缺少 settings');
    if (!Array.isArray(parsed.events) || !Array.isArray(parsed.pages) || !Array.isArray(parsed.dayNotes) || !Array.isArray(parsed.weekNotes)) {
      throw new Error('备份数据结构不完整');
    }
    const holidays = validateHolidayDataset(parsed.holidays);

    // Build clean rows before touching the database.
    const settings: AppSettings = {
      weekStart: parsed.settings.weekStart === 0 ? 0 : 1,
      showLunar: parsed.settings.showLunar !== false,
      showJieQi: parsed.settings.showJieQi !== false,
      showFestivals: parsed.settings.showFestivals !== false,
      theme: THEMES.includes(parsed.settings.theme) ? parsed.settings.theme : 'light',
      language: LANGUAGES.includes(parsed.settings.language) ? parsed.settings.language : 'zh',
      lastView: VIEW_NAMES.includes(parsed.settings.lastView) ? parsed.settings.lastView : 'month',
      lastDate: DATE_RE.test(parsed.settings.lastDate || '') && isValidYmd(parsed.settings.lastDate) ? parsed.settings.lastDate : '',
    };

    const events: Array<CalendarEvent & { id?: number }> = [];
    for (const [i, e] of parsed.events.entries()) {
      if (!e || typeof e !== 'object') throw new Error(`events[${i}] 非法`);
      if (!DATE_RE.test(e.date || '') || !isValidYmd(e.date)) throw new Error(`events[${i}].date 非法`);
      if (typeof e.title !== 'string' || !e.title.trim()) throw new Error(`events[${i}].title 不能为空`);
      const color = EVENT_COLORS.includes(e.color) ? e.color : 'blue';
      const allDay = e.allDay !== false;
      events.push({
        id: Number.isInteger(e.id) && e.id > 0 ? e.id : undefined,
        date: e.date,
        title: e.title.trim(),
        allDay,
        startTime: allDay ? null : typeof e.startTime === 'string' && TIME_RE.test(e.startTime) ? e.startTime : null,
        endTime: allDay ? null : typeof e.endTime === 'string' && TIME_RE.test(e.endTime) ? e.endTime : null,
        notes: typeof e.notes === 'string' ? e.notes : '',
        color,
        createdAt: typeof e.createdAt === 'string' ? e.createdAt : nowIso(),
        updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : nowIso(),
      });
    }

    const dayNotes: DayNote[] = [];
    for (const [i, n] of parsed.dayNotes.entries()) {
      if (!n || !DATE_RE.test(n.date || '') || !isValidYmd(n.date)) throw new Error(`dayNotes[${i}] 非法`);
      if (typeof n.content !== 'string') throw new Error(`dayNotes[${i}].content 非法`);
      dayNotes.push({ date: n.date, content: n.content, updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt : nowIso() });
    }

    const weekNotes: WeekNote[] = [];
    for (const [i, n] of parsed.weekNotes.entries()) {
      if (!n || !DATE_RE.test(n.weekKey || '') || !isValidYmd(n.weekKey)) throw new Error(`weekNotes[${i}] 非法`);
      if (typeof n.content !== 'string') throw new Error(`weekNotes[${i}].content 非法`);
      weekNotes.push({ weekKey: n.weekKey, content: n.content, updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt : nowIso() });
    }

    const pages: Array<NotebookPage & { id?: number }> = [];
    for (const [i, p] of parsed.pages.entries()) {
      if (!p || typeof p !== 'object') throw new Error(`pages[${i}] 非法`);
      pages.push({
        id: Number.isInteger(p.id) && p.id > 0 ? p.id : undefined,
        title: typeof p.title === 'string' ? p.title.trim() : '',
        content: typeof p.content === 'string' ? p.content : '',
        template: TEMPLATES.includes(p.template) ? p.template : 'grid',
        tags: normalizeTags(p.tags),
        createdAt: typeof p.createdAt === 'string' ? p.createdAt : nowIso(),
        updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : nowIso(),
      });
    }

    try {
      this.writeSnapshot('preimport');
    } catch {
      // Even if snapshot fails, still allow explicit import, but try to protect data.
    }

    this.db.run('BEGIN');
    try {
      this.db.exec('DELETE FROM events; DELETE FROM day_notes; DELETE FROM week_notes; DELETE FROM pages; DELETE FROM settings;');
      const put = (key: string, value: string) => this.db.run('INSERT INTO settings(key, value) VALUES(?, ?)', [key, value]);
      put('weekStart', String(settings.weekStart));
      put('showLunar', settings.showLunar ? '1' : '0');
      put('showJieQi', settings.showJieQi ? '1' : '0');
      put('showFestivals', settings.showFestivals ? '1' : '0');
      put('theme', settings.theme);
      put('language', settings.language);
      put('lastView', settings.lastView);
      put('lastDate', settings.lastDate);
      put('holidays', JSON.stringify(holidays));

      for (const e of events) {
        const params = [e.date, e.title, e.allDay ? 1 : 0, e.startTime, e.endTime, e.notes, e.color, e.createdAt, e.updatedAt];
        if (e.id) this.db.run('INSERT INTO events(id, date, title, all_day, start_time, end_time, notes, color, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [e.id, ...params]);
        else this.db.run('INSERT INTO events(date, title, all_day, start_time, end_time, notes, color, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)', params);
      }
      for (const n of dayNotes) {
        this.db.run('INSERT INTO day_notes(date, content, updated_at) VALUES(?, ?, ?)', [n.date, n.content, n.updatedAt]);
      }
      for (const n of weekNotes) {
        this.db.run('INSERT INTO week_notes(week_key, content, updated_at) VALUES(?, ?, ?)', [n.weekKey, n.content, n.updatedAt]);
      }
      for (const p of pages) {
        const params = [p.title, p.content, p.template, JSON.stringify(p.tags), p.createdAt, p.updatedAt];
        if (p.id) this.db.run('INSERT INTO pages(id, title, content, template, tags, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?)', [p.id, ...params]);
        else this.db.run('INSERT INTO pages(title, content, template, tags, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?)', params);
      }
      this.db.run('COMMIT');
    } catch (err) {
      try {
        this.db.run('ROLLBACK');
      } catch {
        // ignore rollback errors
      }
      throw new Error(`导入失败：${(err as Error).message}`);
    }
    this.persist();
    return this.bootstrap();
  }

  async restoreSnapshot(name: string): Promise<BootstrapData> {
    if (!SNAPSHOT_RE.test(name)) throw new Error('快照名称不合法');
    const full = path.join(this.snapshotsDir, name);
    if (!fs.existsSync(full)) throw new Error('快照不存在');
    try {
      this.writeSnapshot('prerestore');
    } catch {
      // best effort
    }
    try {
      this.db.close();
    } catch {
      // ignore
    }
    fs.copyFileSync(full, this.dbPath);
    await this.load();
    this.maybeSnapshot();
    return this.bootstrap();
  }

  bootstrap(): BootstrapData {
    return {
      settings: this.readSettings(),
      holidays: this.getHolidays(),
      events: this.listEvents(),
      dayNotes: this.listDayNotes(),
      weekNotes: this.listWeekNotes(),
      pages: this.listPages(),
      snapshots: this.listSnapshots(),
      dataDir: this.dataDir,
    };
  }
}
