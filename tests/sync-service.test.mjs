import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { DatabaseService } = require('../dist-electron/electron/database.js');
const { SyncService } = require('../dist-electron/electron/sync.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wasmPath = path.join(root, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
const bundled = JSON.parse(fs.readFileSync(path.join(root, 'resources', 'holidays-2027.json'), 'utf8'));

async function makeDb(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new DatabaseService(dir, wasmPath, bundled);
  await db.init();
  return db;
}

/** Minimal in-memory PostgREST stand-in: enough for SyncService's REST calls. */
function makeServer(t) {
  const tables = {
    events: [],
    pages: [],
    day_notes: [],
    week_notes: [],
    workspace_settings: [],
    workspace_holidays: [],
  };
  const natural = { workspace_settings: ['workspace_id', 'key'], workspace_holidays: ['workspace_id'] };
  let clock = 0;
  const tick = () => `2027-01-01T00:00:${String(++clock).padStart(2, '0')}.000Z`;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const table = url.pathname.replace(/^\/rest\/v1\//, '');
    const rows = tables[table];
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (!rows) return send(404, { message: 'unknown table' });
    if (req.method === 'GET') {
      const ws = url.searchParams.get('workspace_id');
      let out = rows.slice();
      if (ws && ws.startsWith('eq.')) out = out.filter((r) => r.workspace_id === ws.slice(3));
      out.sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)));
      return send(200, out);
    }
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      if (req.method === 'POST') {
        const keys = natural[table];
        const existing = keys ? rows.find((r) => keys.every((k) => r[k] === body[k])) : null;
        if (existing) {
          Object.assign(existing, body, { version: existing.version + 1, updated_at: tick() });
          return send(201, [existing]);
        }
        const row = { id: body.id ?? randomUUID(), ...body, version: 1, created_at: tick(), updated_at: tick() };
        rows.push(row);
        return send(201, [row]);
      }
      if (req.method === 'PATCH') {
        const id = url.searchParams.get('id');
        const version = url.searchParams.get('version');
        const row = rows.find(
          (r) =>
            (!id || r.id === id.slice(3)) &&
            (!version || r.version === Number(version.slice(3))) &&
            (!url.searchParams.get('workspace_id') || r.workspace_id === url.searchParams.get('workspace_id').slice(3)),
        );
        if (!row) return send(200, []);
        Object.assign(row, body, { version: row.version + 1, updated_at: tick() });
        return send(200, [row]);
      }
      send(405, { message: 'method not allowed' });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      t.after(() => new Promise((r) => server.close(r)));
      resolve({ url: `http://127.0.0.1:${server.address().port}`, tables });
    });
  });
}

const configure = (service, port, userId) =>
  service.configure({
    url: `http://127.0.0.1:${port}/`,
    anonKey: 'anon-key',
    accessToken: `token-${userId}`,
    userId,
    workspaceId: 'ws-family',
  });

test('同步引擎：上传、另一设备拉取、设置/节假日同步与冲突副本', async (t) => {
  const { url, tables } = await makeServer(t);
  const port = new URL(url).port;
  const dbA = await makeDb(t, 'calnb-sync-a-');
  const dbB = await makeDb(t, 'calnb-sync-b-');
  const svcA = new SyncService(dbA, () => {});
  const svcB = new SyncService(dbB, () => {});

  dbA.setSetting('theme', 'dark');
  const evA = dbA.saveEvent({ date: '2027-04-01', title: '设备A的日程', allDay: false, startTime: '09:00', endTime: '10:00', notes: 'A备注', color: 'sage', reminderOffsetMinutes: 60 });
  dbA.saveDayNote('2027-04-01', 'A日备注');
  dbA.saveWeekNote('2027-03-29', 'A周备注');
  dbA.createPage({ title: 'A笔记', content: 'A内容', template: 'grid', tags: ['A'] });

  assert.equal(tables.events.length, 0);
  configure(svcA, port, 'user-a');
  // SyncService caches config internally; apply to a fresh instance via same exported class shape.
  void evA;

  // The module exports a class; configure() works through the instance.
  const statusA = await svcA.run();
  assert.equal(statusA.configured, true);
  assert.equal(statusA.error, '');
  assert.equal(tables.events.length, 1);
  assert.equal(tables.pages.length, 1);
  assert.equal(tables.day_notes.length, 1);
  assert.equal(tables.week_notes.length, 1);
  assert.equal(tables.workspace_settings.some((r) => r.key === 'theme' && r.value === 'dark'), true);
  assert.equal(tables.workspace_holidays.length, 1);
  assert.equal(tables.events[0].title, '设备A的日程');
  assert.equal(tables.events[0].reminder_offset_minutes, 60);
  assert.equal(dbA.countDirtyEntities(), 0);

  // Device B joins the same workspace and pulls everything.
  configure(svcB, port, 'user-b');
  const statusB = await svcB.run();
  assert.equal(statusB.error, '');
  const bootB = dbB.bootstrap();
  assert.equal(bootB.events.length, 1);
  assert.equal(bootB.events[0].title, '设备A的日程');
  assert.equal(bootB.events[0].reminderOffsetMinutes, 60);
  assert.equal(bootB.pages.length, 1);
  assert.equal(bootB.pages[0].title, 'A笔记');
  assert.equal(bootB.dayNotes[0].content, 'A日备注');
  assert.equal(bootB.weekNotes[0].content, 'A周备注');
  assert.equal(bootB.settings.theme, 'dark');
  assert.equal(bootB.holidays.holidays.length, 34);

  // B edits the same event and syncs first; A then edits it too and syncs later.
  const evB = bootB.events[0];
  dbB.saveEvent({ ...evB, title: '设备B的修改' });
  assert.equal((await svcB.run()).error, '');
  assert.equal(tables.events.length, 1);
  assert.equal(tables.events[0].title, '设备B的修改');

  const evA2 = dbA.listEvents()[0];
  dbA.saveEvent({ ...evA2, title: '设备A的修改', notes: 'A新备注' });
  const conflictStatus = await svcA.run();
  assert.equal(conflictStatus.error, '');
  assert.equal(conflictStatus.conflicts, 1);
  assert.equal(tables.events.length, 2);
  const titles = tables.events.map((e) => e.title).sort();
  assert.equal(titles.some((x) => x === '设备B的修改'), true);
  assert.equal(titles.some((x) => /^设备A的修改（冲突副本/.test(x)), true);
  assert.equal(dbA.countDirtyEntities(), 0);

  // B receives the conflict copy on its next pull.
  assert.equal((await svcB.run()).error, '');
  const eventsB = dbB.listEvents();
  assert.equal(eventsB.length, 2);
  assert.equal(eventsB.some((e) => e.title === '设备B的修改'), true);
  assert.equal(eventsB.some((e) => /^设备A的修改（冲突副本/.test(e.title)), true);
  // Local A keeps the remote winner plus the preserved local edit.
  const eventsA = dbA.listEvents();
  assert.equal(eventsA.length, 2);
  assert.equal(eventsA.some((e) => e.title === '设备B的修改'), true);
  assert.equal(eventsA.some((e) => /^设备A的修改（冲突副本/.test(e.title)), true);
  assert.equal(eventsA.some((e) => e.notes === 'A新备注'), true);

  // Soft delete replicates across devices.
  const toDelete = eventsB.find((e) => e.title === '设备B的修改');
  dbB.deleteEvent(toDelete.id);
  assert.equal((await svcB.run()).error, '');
  assert.equal((await svcA.run()).error, '');
  assert.equal(dbA.listEvents().length, 1);
});

test('同步引擎：未配置时安全空跑，错误配置被拒绝', async (t) => {
  const db = await makeDb(t, 'calnb-sync-idle-');
  const svc = new SyncService(db, () => {});
  assert.equal(svc.isConfigured(), false);
  const status = await svc.run();
  assert.equal(status.configured, false);
  assert.throws(() => svc.configure({ url: 'not-a-url', anonKey: 'k', accessToken: 't', userId: 'u', workspaceId: 'w' }), /Supabase URL/);
  assert.equal(svc.configure(null).configured, false);
});
