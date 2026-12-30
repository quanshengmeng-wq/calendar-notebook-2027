import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { DatabaseService } = require('../dist-electron/electron/database.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wasmPath = path.join(root, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
const bundled = JSON.parse(fs.readFileSync(path.join(root, 'resources', 'holidays-2027.json'), 'utf8'));

async function makeDb(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'calnb-sync-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new DatabaseService(dir, wasmPath, bundled);
  await db.init();
  return { db, dir };
}

const eventInput = (over = {}) => ({
  date: '2027-03-05',
  title: '本地日程',
  allDay: false,
  startTime: '09:00',
  endTime: '10:00',
  notes: '本地备注',
  color: 'blue',
  reminderOffsetMinutes: 15,
  ...over,
});

test('日程提醒偏移：保存、读取与非法值拒绝', async (t) => {
  const { db } = await makeDb(t);
  const ev = db.saveEvent(eventInput({ reminderOffsetMinutes: 30 }));
  assert.equal(ev.reminderOffsetMinutes, 30);
  assert.equal(db.getEvent(ev.id).reminderOffsetMinutes, 30);
  assert.equal(db.saveEvent(eventInput({ id: ev.id, reminderOffsetMinutes: null })).reminderOffsetMinutes, null);
  assert.equal(db.getEvent(ev.id).reminderOffsetMinutes, null);
  assert.throws(() => db.saveEvent(eventInput({ reminderOffsetMinutes: 7 })), /提醒/);
  assert.throws(() => db.saveEvent(eventInput({ reminderOffsetMinutes: -5 })), /提醒/);
});

test('软删除与回收站：四类内容均可恢复和彻底删除', async (t) => {
  const { db } = await makeDb(t);
  const ev = db.saveEvent(eventInput());
  const page = db.createPage({ title: '回收笔记', content: '正文' });
  db.saveDayNote('2027-03-05', '日内容');
  db.saveWeekNote('2027-03-01', '周内容');

  assert.equal(db.deleteEvent(ev.id), true);
  assert.equal(db.deletePage(page.id), true);
  assert.equal(db.deleteDayNote('2027-03-05'), true);
  assert.equal(db.deleteWeekNote('2027-03-01'), true);

  const boot = db.bootstrap();
  assert.equal(boot.events.length, 0);
  assert.equal(boot.pages.length, 0);
  assert.equal(boot.dayNotes.length, 0);
  assert.equal(boot.weekNotes.length, 0);
  assert.equal(boot.recycle.length, 4);
  assert.deepEqual(new Set(boot.recycle.map((r) => r.kind)), new Set(['event', 'page', 'dayNote', 'weekNote']));
  assert.equal(boot.recycle.find((r) => r.kind === 'event').title, '本地日程');
  assert.equal(db.search('本地').length, 0);

  const restored = db.restoreRecycle('event', String(ev.id));
  assert.equal(restored.events.length, 1);
  assert.equal(restored.recycle.length, 3);
  db.restoreRecycle('page', String(page.id));
  db.restoreRecycle('dayNote', '2027-03-05');
  db.restoreRecycle('weekNote', '2027-03-01');
  assert.equal(db.bootstrap().recycle.length, 0);
  assert.equal(db.bootstrap().pages.length, 1);

  db.deleteEvent(ev.id);
  const purged = db.purgeRecycle('event', String(ev.id));
  assert.equal(purged.recycle.length, 0);
  assert.equal(db.getEvent(ev.id) ?? null, null);
  assert.equal(db.getSyncState('event', String(ev.id)), undefined);
});

test('脏标记与快照：只推送被修改过的内容', async (t) => {
  const { db } = await makeDb(t);
  db.clearSyncState();
  const ev = db.saveEvent(eventInput());
  db.createPage({ title: '页面' });
  db.setSetting('theme', 'dark');
  db.setSetting('lastView', 'year'); // device-local, not synced
  const snapshot = db.getSyncSnapshot();
  const dirty = (type) => snapshot.state.filter((s) => s.entityType === type && s.dirty).length;
  assert.equal(dirty('event'), 1);
  assert.equal(dirty('page'), 1);
  assert.equal(dirty('setting'), 1);
  assert.equal(snapshot.settings.theme, 'dark');
  assert.equal(snapshot.state.some((s) => s.localKey === 'lastView'), false);
  assert.equal(db.countDirtyEntities() >= 3, true);
  db.syncUpsertState({ entityType: 'event', localKey: String(ev.id), remoteId: 'r-1', version: 1, basePayload: '{}', dirty: false, deleted: false });
  assert.equal(db.countDirtyEntities(), 2);
});

test('远端冲突：保留本地编辑为冲突副本并应用远端版本', async (t) => {
  const { db } = await makeDb(t);
  const ev = db.saveEvent(eventInput({ title: '本地标题', notes: '本地内容' }));
  db.syncUpsertState({
    entityType: 'event',
    localKey: String(ev.id),
    remoteId: 'uuid-1',
    version: 1,
    basePayload: '{}',
    dirty: true,
    deleted: false,
  });
  const remote = {
    id: 'uuid-1',
    workspace_id: 'ws-1',
    date: '2027-03-06',
    title: '远端标题',
    all_day: false,
    start_time: '14:00',
    end_time: '15:00',
    notes: '远端内容',
    color: 'sage',
    reminder_offset_minutes: 60,
    version: 2,
    updated_at: '2027-03-01T00:00:00.000Z',
    deleted_at: null,
  };
  // SyncService preserves the local edit as a conflict copy before applying the newer remote row.
  assert.equal(db.createConflictCopy('event', String(ev.id)), true);
  assert.equal(db.applyRemoteEntity('event', remote, 'uuid-1'), true);
  const events = db.listEvents();
  assert.equal(events.length, 2);
  const applied = events.find((e) => e.id === ev.id);
  assert.equal(applied.title, '远端标题');
  assert.equal(applied.reminderOffsetMinutes, 60);
  const copy = events.find((e) => e.id !== ev.id);
  assert.match(copy.title, /本地标题（冲突副本/);
  assert.equal(copy.notes, '本地内容');
  assert.equal(db.getSyncState('event', String(ev.id)).dirty, false);
  assert.equal(db.getSyncState('event', String(copy.id)).dirty, true);

  // A brand-new remote row creates a local row and records its remote id mapping.
  const fresh = { ...remote, id: 'uuid-2', title: '新远端日程', version: 1, updated_at: '2027-03-02T00:00:00.000Z' };
  assert.equal(db.applyRemoteEntity('event', fresh, 'uuid-2'), true);
  const inserted = db.listEvents().find((e) => e.title === '新远端日程');
  assert.ok(inserted);
  const st = db.getSyncState('event', String(inserted.id));
  assert.equal(st.remoteId, 'uuid-2');
  assert.equal(st.dirty, false);
  assert.equal(st.version, 1);
});
