import { randomUUID } from 'node:crypto';
import type { DatabaseService, SyncSnapshot, SyncStateRow } from './database';
import { SYNCED_SETTINGS } from './database';
import type { RecycleKind, SyncConfigureInput, SyncStatus } from '../src/shared/types';

type UuidType = 'event' | 'page';
type NaturalType = 'day_note' | 'week_note';
type SyncEntityType = UuidType | NaturalType | 'setting' | 'holidays';

interface PullStats {
  changed: boolean;
  conflicts: number;
}

const TABLE: Record<SyncEntityType, string> = {
  event: 'events',
  page: 'pages',
  day_note: 'day_notes',
  week_note: 'week_notes',
  setting: 'workspace_settings',
  holidays: 'workspace_holidays',
};

class SyncService {
  private cfg: SyncConfigureInput | null = null;
  private status: SyncStatus = {
    configured: false,
    syncing: false,
    lastSyncedAt: '',
    pending: 0,
    error: '',
    conflicts: 0,
    revision: 0,
  };
  private running: Promise<SyncStatus> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private configuredScope = '';

  constructor(
    private readonly db: DatabaseService,
    private readonly notify: (status: SyncStatus) => void,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.cfg);
  }

  /** Restores the persisted "last synced at" marker shown in the UI after launch. */
  restore(): void {
    this.status = {
      ...this.status,
      pending: this.db.countDirtyEntities(),
      lastSyncedAt: this.db.getSyncMeta().lastSyncedAt || '',
    };
  }

  private emit(): void {
    this.status = { ...this.status, pending: this.db.countDirtyEntities() };
    this.notify({ ...this.status });
  }

  private deviceId(): string {
    let id = this.db.getSyncMeta().deviceId;
    if (!id) {
      id = randomUUID();
      this.db.setSyncMeta('deviceId', id);
      this.db.persistNow();
    }
    return id;
  }

  getStatus(): SyncStatus {
    this.status = {
      ...this.status,
      configured: Boolean(this.cfg),
      pending: this.db.countDirtyEntities(),
      lastSyncedAt: this.status.lastSyncedAt || this.db.getSyncMeta().lastSyncedAt || '',
    };
    return { ...this.status };
  }

  configure(input: SyncConfigureInput | null): SyncStatus {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!input) {
      this.cfg = null;
      this.configuredScope = '';
      this.status = { ...this.status, configured: false, syncing: false, error: '', pending: this.db.countDirtyEntities() };
      this.emit();
      return this.getStatus();
    }
    if (!input.url || !input.anonKey || !input.accessToken || !input.userId || !input.workspaceId) {
      throw new Error('同步配置不完整');
    }
    let url: string;
    try {
      url = new URL(input.url).toString().replace(/\/$/, '');
    } catch {
      throw new Error('Supabase URL 不合法');
    }
    if (!/^https?:\/\//.test(url)) throw new Error('Supabase URL 不合法');
    const scope = `${url}|${input.workspaceId}|${input.userId}`;
    if (scope !== this.configuredScope) {
      const meta = this.db.getSyncMeta();
      // A different workspace must not inherit old remote-id mappings. Keep all local
      // content and offer it to the new workspace as unsynced records.
      if (meta.activeWorkspaceId !== input.workspaceId) {
        this.db.clearSyncState();
        this.db.setSyncMeta('activeWorkspaceId', input.workspaceId);
        this.db.markContentDirty();
        this.db.setSyncMeta('lastSyncedAt', '');
        this.status.lastSyncedAt = '';
      }
      this.configuredScope = scope;
      this.status.conflicts = 0;
      this.status.error = '';
    }
    this.cfg = {
      url,
      anonKey: input.anonKey,
      accessToken: input.accessToken,
      userId: input.userId,
      workspaceId: input.workspaceId,
    };
    this.deviceId();
    this.status = { ...this.status, configured: true, pending: this.db.countDirtyEntities() };
    this.emit();
    return this.getStatus();
  }

  schedule(delay = 500): void {
    if (!this.cfg) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, delay);
  }

  async run(): Promise<SyncStatus> {
    if (!this.cfg) return this.getStatus();
    if (this.running) return this.running;
    this.running = this.runInternal();
    try {
      return await this.running;
    } finally {
      this.running = null;
      this.emit();
    }
  }

  private async runInternal(): Promise<SyncStatus> {
    const cfg = this.cfg;
    if (!cfg) return this.getStatus();
    this.status = { ...this.status, syncing: true, error: '' };
    this.emit();
    try {
      const stats = await this.pullAll();
      if (stats.changed) this.status.revision += 1;
      this.status.conflicts += stats.conflicts;
      await this.pushAll();
      const now = new Date().toISOString();
      this.status.lastSyncedAt = now;
      this.status.error = '';
      this.db.setSyncMeta('lastSyncedAt', now);
      this.db.persistNow();
      return this.getStatus();
    } catch (err) {
      const message = (err as Error).message || '同步失败';
      this.status.error = /fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|network/i.test(message)
        ? '无法连接云端，请检查网络；本地数据已保留，将自动重试。'
        : message;
      return this.getStatus();
    } finally {
      this.status = { ...this.status, syncing: false };
    }
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const cfg = this.cfg;
    if (!cfg) throw new Error('尚未配置同步');
    let res: Response;
    try {
      res = await fetch(`${cfg.url}/rest/v1/${path}`, {
        ...init,
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.accessToken}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(init.headers || {}),
        },
      });
    } catch (err) {
      throw new Error(`网络请求失败：${(err as Error).message}`);
    }
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      if (res.status === 401) throw new Error('登录已过期，请重新登录后再同步');
      const msg =
        (data && (data.message || data.hint || data.details)) ||
        (typeof text === 'string' && text.trim().slice(0, 180)) ||
        `HTTP ${res.status}`;
      throw new Error(`同步请求失败：${msg}`);
    }
    return data as T;
  }

  private async fetchTable(table: string): Promise<Record<string, any>[]> {
    const cfg = this.cfg as SyncConfigureInput;
    const rows = await this.request<Record<string, any>[]>(
      `${table}?select=*&workspace_id=eq.${encodeURIComponent(cfg.workspaceId)}&order=updated_at.asc`,
      { method: 'GET' },
    );
    return Array.isArray(rows) ? rows : [];
  }

  private syncIdFor(kind: RecycleKind): string {
    return kind;
  }

  private async pullAll(): Promise<PullStats> {
    const cfg = this.cfg as SyncConfigureInput;
    void cfg;
    const stats: PullStats = { changed: false, conflicts: 0 };
    const [events, pages, dayNotes, weekNotes, settings, holidays] = await Promise.all([
      this.fetchTable('events'),
      this.fetchTable('pages'),
      this.fetchTable('day_notes'),
      this.fetchTable('week_notes'),
      this.fetchTable('workspace_settings'),
      this.fetchTable('workspace_holidays'),
    ]);
    const snapshot = this.db.getSyncSnapshot();

    for (const row of events) this.pullUuid('event', row, stats);
    for (const row of pages) this.pullUuid('page', row, stats);
    for (const row of dayNotes) this.pullNatural('day_note', row, snapshot, stats);
    for (const row of weekNotes) this.pullNatural('week_note', row, snapshot, stats);

    for (const row of settings) {
      const key = String(row.key ?? '');
      if (!(SYNCED_SETTINGS as readonly string[]).includes(key)) continue;
      const st = this.db.getSyncState('setting', key);
      if (st?.dirty) continue; // local setting changes win and are pushed below
      if (st && st.version === Number(row.version)) continue;
      if (this.db.applyRemoteEntity('setting', { key, value: row.value ?? '', version: row.version, updated_at: row.updated_at, deleted_at: row.deleted_at ?? null }, null)) {
        stats.changed = true;
      }
    }
    const holidayRow = holidays[0];
    const holidayState = this.db.getSyncState('holidays', 'dataset');
    if (!holidayState?.dirty) {
      if (holidayRow) {
        if (!holidayState || holidayState.version !== Number(holidayRow.version)) {
          if (this.db.applyRemoteEntity('holidays', { dataset: holidayRow.dataset, version: holidayRow.version, updated_at: holidayRow.updated_at, deleted_at: holidayRow.deleted_at ?? null }, null)) {
            stats.changed = true;
          }
        }
      }
    }

    // If this workspace has no setting/holiday row yet (new workspace), seed it with
    // this device's current values. Existing remote rows were applied above.
    for (const key of SYNCED_SETTINGS) {
      if (!this.db.getSyncState('setting', key)) this.db.markEntityDirty('setting', key);
    }
    if (!this.db.getSyncState('holidays', 'dataset')) this.db.markEntityDirty('holidays', 'dataset');
    this.db.persistNow();
    return stats;
  }

  private pullUuid(type: UuidType, row: Record<string, any>, stats: PullStats): void {
    const remoteId = String(row.id);
    const remoteVersion = Number(row.version ?? 0);
    const st = this.db.getSyncStateByRemoteId(type, remoteId);
    if (!st) {
      if (this.db.applyRemoteEntity(type, row, remoteId)) stats.changed = true;
      return;
    }
    if (st.dirty) {
      if (remoteVersion > st.version) {
        if (st.deleted) {
          // Local delete vs remote edit: keep the deletion, preserve the remote edit
          // as a conflict copy, then retry the tombstone push against the new version.
          this.db.createConflictCopyFromRemote(type, row);
          this.db.syncUpsertState({
            entityType: type,
            localKey: st.localKey,
            remoteId,
            version: remoteVersion,
            basePayload: JSON.stringify(row),
            dirty: true,
            deleted: true,
          });
          stats.conflicts += 1;
          stats.changed = true;
        } else {
          this.db.createConflictCopy(type, st.localKey);
          this.db.applyRemoteEntity(type, row, remoteId);
          stats.conflicts += 1;
          stats.changed = true;
        }
      }
      return;
    }
    if (st.version === remoteVersion) return;
    if (this.db.applyRemoteEntity(type, row, remoteId)) stats.changed = true;
  }

  private pullNatural(type: NaturalType, row: Record<string, any>, snapshot: SyncSnapshot, stats: PullStats): void {
    const natural = String(type === 'day_note' ? row.date : row.week_key);
    const remoteVersion = Number(row.version ?? 0);
    const st = this.db.getSyncState(type, natural);
    if (!st) {
      const local = type === 'day_note' ? snapshot.dayNotes.find((n) => n.date === natural) : snapshot.weekNotes.find((n) => n.weekKey === natural);
      if (local && !local.deletedAt && local.content !== String(row.content ?? '')) {
        this.db.createConflictCopy(type, natural);
        stats.conflicts += 1;
        stats.changed = true;
      }
      if (this.db.applyRemoteEntity(type, row, String(row.id))) stats.changed = true;
      return;
    }
    if (st.dirty) {
      if (remoteVersion > st.version) {
        if (st.deleted) {
          this.db.createConflictCopyFromRemote(type, row);
          this.db.syncUpsertState({
            entityType: type,
            localKey: st.localKey,
            remoteId: String(row.id),
            version: remoteVersion,
            basePayload: JSON.stringify(row),
            dirty: true,
            deleted: true,
          });
          stats.conflicts += 1;
          stats.changed = true;
        } else {
          this.db.createConflictCopy(type, st.localKey);
          this.db.applyRemoteEntity(type, row, String(row.id));
          stats.conflicts += 1;
          stats.changed = true;
        }
      }
      return;
    }
    if (st.version === remoteVersion) return;
    if (this.db.applyRemoteEntity(type, row, String(row.id))) stats.changed = true;
  }

  private async pushAll(): Promise<void> {
    this.db.purgeExpiredDeleted();
    const snapshot = this.db.getSyncSnapshot();
    const device = this.deviceId();
    const cfg = this.cfg as SyncConfigureInput;
    const events = new Map(snapshot.events.map((e) => [String(e.id), e]));
    const pages = new Map(snapshot.pages.map((p) => [String(p.id), p]));
    const dayNotes = new Map(snapshot.dayNotes.map((n) => [n.date, n]));
    const weekNotes = new Map(snapshot.weekNotes.map((n) => [n.weekKey, n]));

    const states = snapshot.state.filter((s) => s.dirty);
    for (const st of states) {
      if (st.entityType === 'event') {
        const local = events.get(st.localKey);
        if (!local) {
          this.db.deleteSyncState('event', st.localKey);
          continue;
        }
        await this.pushUuid('event', TABLE.event, st, local, {
          workspace_id: cfg.workspaceId,
          date: local.date,
          title: local.title,
          all_day: local.allDay,
          start_time: local.startTime,
          end_time: local.endTime,
          notes: local.notes,
          color: local.color,
          reminder_offset_minutes: local.reminderOffsetMinutes,
          deleted_at: local.deletedAt,
          created_at: local.createdAt,
          device_id: device,
        });
      } else if (st.entityType === 'page') {
        const local = pages.get(st.localKey);
        if (!local) {
          this.db.deleteSyncState('page', st.localKey);
          continue;
        }
        await this.pushUuid('page', TABLE.page, st, local, {
          workspace_id: cfg.workspaceId,
          title: local.title,
          content: local.content,
          template: local.template,
          tags: local.tags,
          deleted_at: local.deletedAt,
          created_at: local.createdAt,
          device_id: device,
        });
      } else if (st.entityType === 'day_note') {
        const local = dayNotes.get(st.localKey);
        if (!local) {
          this.db.deleteSyncState('day_note', st.localKey);
          continue;
        }
        await this.pushNatural('day_note', st, {
          workspace_id: cfg.workspaceId,
          date: local.date,
          content: local.content,
          deleted_at: local.deletedAt,
          device_id: device,
        });
      } else if (st.entityType === 'week_note') {
        const local = weekNotes.get(st.localKey);
        if (!local) {
          this.db.deleteSyncState('week_note', st.localKey);
          continue;
        }
        await this.pushNatural('week_note', st, {
          workspace_id: cfg.workspaceId,
          week_key: local.weekKey,
          content: local.content,
          deleted_at: local.deletedAt,
          device_id: device,
        });
      } else if (st.entityType === 'setting') {
        if (!(SYNCED_SETTINGS as readonly string[]).includes(st.localKey)) continue;
        const value = snapshot.settings[st.localKey] ?? '';
        const row = await this.request<Record<string, any>[]>(`workspace_settings?on_conflict=workspace_id,key`, {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify({ workspace_id: cfg.workspaceId, key: st.localKey, value, deleted_at: null, device_id: device }),
        });
        if (row[0]) this.recordPush('setting', st.localKey, row[0], null);
      } else if (st.entityType === 'holidays') {
        const row = await this.request<Record<string, any>[]>(`workspace_holidays?on_conflict=workspace_id`, {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify({ workspace_id: cfg.workspaceId, dataset: snapshot.holidays, deleted_at: null, device_id: device }),
        });
        if (row[0]) this.recordPush('holidays', 'dataset', row[0], null);
      }
    }
    this.db.persistNow();
  }

  private recordPush(entityType: SyncEntityType, localKey: string, row: Record<string, any>, remoteId: string | null): void {
    this.db.syncUpsertState({
      entityType,
      localKey,
      remoteId,
      version: Number(row.version ?? 0),
      basePayload: JSON.stringify(row),
      dirty: false,
      deleted: Boolean(row.deleted_at),
    });
  }

  private async pushUuid(type: UuidType, table: string, st: SyncStateRow, local: any, body: Record<string, any>): Promise<void> {
    const remoteId = st.remoteId;
    const device = this.deviceId();
    if (local.deletedAt || st.deleted) {
      if (!remoteId) {
        this.db.hardDeleteLocalEntity(type, st.localKey);
        return;
      }
      const data = await this.request<Record<string, any>[]>(`${table}?id=eq.${encodeURIComponent(remoteId)}&version=eq.${st.version}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ deleted_at: local.deletedAt ?? new Date().toISOString(), device_id: device }),
      });
      if (!Array.isArray(data) || data.length === 0) {
        this.status.conflicts += 1;
        return;
      }
      this.recordPush(type, st.localKey, data[0], remoteId);
      return;
    }
    if (remoteId) {
      const data = await this.request<Record<string, any>[]>(`${table}?id=eq.${encodeURIComponent(remoteId)}&version=eq.${st.version}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ ...body, deleted_at: null, device_id: device }),
      });
      if (!Array.isArray(data) || data.length === 0) {
        this.status.conflicts += 1;
        return;
      }
      this.recordPush(type, st.localKey, data[0], remoteId);
      return;
    }
    const data = await this.request<Record<string, any>[]>(table, {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ ...body, deleted_at: null, device_id: device }),
    });
    const created = Array.isArray(data) ? data[0] : null;
    if (!created?.id) throw new Error('云端未返回新建记录');
    this.recordPush(type, st.localKey, created, String(created.id));
  }

  private async pushNatural(type: NaturalType, st: SyncStateRow, body: Record<string, any>): Promise<void> {
    const table = TABLE[type];
    const keyCol = type === 'day_note' ? 'date' : 'week_key';
    const device = this.deviceId();
    if (st.deleted || body.deleted_at) {
      if (!st.remoteId) {
        this.db.hardDeleteLocalEntity(type, st.localKey);
        return;
      }
      const data = await this.request<Record<string, any>[]>(`${table}?id=eq.${encodeURIComponent(st.remoteId)}&version=eq.${st.version}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ deleted_at: body.deleted_at ?? new Date().toISOString(), device_id: device }),
      });
      if (!Array.isArray(data) || data.length === 0) {
        this.status.conflicts += 1;
        return;
      }
      this.recordPush(type, st.localKey, data[0], st.remoteId);
      return;
    }
    if (st.remoteId) {
      const data = await this.request<Record<string, any>[]>(`${table}?id=eq.${encodeURIComponent(st.remoteId)}&version=eq.${st.version}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ content: body.content, deleted_at: null, device_id: device }),
      });
      if (!Array.isArray(data) || data.length === 0) {
        this.status.conflicts += 1;
        return;
      }
      this.db.applyRemoteEntity(type, data[0], st.remoteId);
      return;
    }
    const data = await this.request<Record<string, any>[]>(table, {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ ...body, device_id: device, deleted_at: null }),
    });
    const created = Array.isArray(data) ? data[0] : null;
    if (!created?.id) throw new Error('云端未返回新建记录');
    this.db.applyRemoteEntity(type, created, String(created.id));
    // applyRemoteEntity matched the natural key and updated sync_state.
    void keyCol;
  }

  /** Soft-deleted rows older than 30 days are purged after their tombstone was pushed. */
  private markExpiredHardDeletes(): void {
    this.db.purgeExpiredDeleted();
  }
}

export { SyncService };
