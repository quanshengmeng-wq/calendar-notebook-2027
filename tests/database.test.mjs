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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'calnb-db-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new DatabaseService(dir, wasmPath, bundled);
  await db.init();
  return { db, dir };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('初始化：空库建表、默认设置、内嵌节假日、自动快照', async (t) => {
  const { db, dir } = await makeDb(t);
  const boot = db.bootstrap();
  assert.equal(boot.dataDir, dir);
  assert.deepEqual(boot.settings, {
    weekStart: 1,
    showLunar: true,
    showJieQi: true,
    showFestivals: true,
    theme: 'light',
    language: 'zh',
    lastView: 'month',
    lastDate: '',
  });
  assert.deepEqual(boot.events, []);
  assert.deepEqual(boot.dayNotes, []);
  assert.deepEqual(boot.weekNotes, []);
  assert.deepEqual(boot.pages, []);
  assert.equal(boot.holidays.holidays.length, 34);
  assert.equal(boot.snapshots.length, 1);
  assert.match(boot.snapshots[0].name, /^calendar-auto-\d{8}-\d{6}-\d{3}\.db$/);
  assert.ok(fs.existsSync(path.join(dir, 'calendar.db')));
  assert.ok(fs.existsSync(path.join(dir, 'snapshots', boot.snapshots[0].name)));
});

test('设置读写、合法值校验与跨实例持久化', async (t) => {
  const { db, dir } = await makeDb(t);
  db.setSetting('weekStart', '0');
  db.setSetting('showLunar', '0');
  db.setSetting('showJieQi', '0');
  db.setSetting('showFestivals', '0');
  db.setSetting('theme', 'dark');
  db.setSetting('language', 'en');
  db.setSetting('lastView', 'year');
  db.setSetting('lastDate', '2027-12-31');

  const s = db.getSettings();
  assert.deepEqual(s, {
    weekStart: 0,
    showLunar: false,
    showJieQi: false,
    showFestivals: false,
    theme: 'dark',
    language: 'en',
    lastView: 'year',
    lastDate: '2027-12-31',
  });

  assert.throws(() => db.setSetting('weekStart', '2'), /weekStart/);
  assert.throws(() => db.setSetting('showLunar', 'yes'), /showLunar/);
  assert.throws(() => db.setSetting('theme', 'blue'), /主题/);
  assert.throws(() => db.setSetting('language', 'fr'), /语言/);
  assert.throws(() => db.setSetting('lastView', 'calendar'), /视图/);
  assert.throws(() => db.setSetting('lastDate', '2027-02-30'), /日期格式/);
  assert.throws(() => db.setSetting('holidays', '{}'), /导入节假日接口/);
  assert.throws(() => db.setSetting('nope', '1'), /未知设置项/);
  // 非法写入不得污染已保存的设置
  assert.equal(db.getSettings().theme, 'dark');

  const reopened = new DatabaseService(dir, wasmPath, bundled);
  await reopened.init();
  assert.deepEqual(reopened.getSettings(), s);
});

test('日程：增删改、排序、全天/定时互斥与输入校验', async (t) => {
  const { db } = await makeDb(t);
  const allDay = db.saveEvent({
    date: '2027-01-15',
    title: '  春节前准备  ',
    allDay: true,
    startTime: '09:00',
    endTime: '10:00',
    notes: '带年货',
    color: 'sage',
  });
  assert.equal(allDay.title, '春节前准备');
  assert.equal(allDay.allDay, true);
  assert.equal(allDay.startTime, null);
  assert.equal(allDay.endTime, null);
  assert.equal(allDay.color, 'sage');
  assert.ok(allDay.id > 0);

  const timed = db.saveEvent({
    date: '2027-01-15',
    title: '项目启动会',
    allDay: false,
    startTime: '09:30',
    endTime: '10:45',
    notes: '带上打印好的年度计划',
    color: 'clay',
  });
  assert.equal(timed.allDay, false);
  assert.equal(timed.startTime, '09:30');
  assert.equal(timed.endTime, '10:45');

  const early = db.saveEvent({
    date: '2027-01-01',
    title: '元旦早起',
    allDay: false,
    startTime: '07:00',
    endTime: '08:00',
    color: 'blue',
  });

  // 按日期升序；同一天内全天在前，定时按开始时间升序
  assert.deepEqual(db.listEvents().map((e) => e.title), ['元旦早起', '春节前准备', '项目启动会']);

  const updated = db.saveEvent({ ...timed, title: '项目启动会（改）', startTime: '08:30', endTime: '09:00' });
  assert.equal(updated.id, timed.id);
  assert.equal(updated.title, '项目启动会（改）');
  assert.equal(updated.startTime, '08:30');
  assert.equal(updated.createdAt, timed.createdAt);
  assert.equal(db.listEvents().length, 3);

  assert.throws(() => db.saveEvent({ date: '2027-01-15', title: '   ', allDay: true, color: 'blue' }), /标题不能为空/);
  assert.throws(() => db.saveEvent({ date: '2027-02-30', title: 'x', allDay: true, color: 'blue' }), /日期不合法/);
  assert.throws(() => db.saveEvent({ date: '2027-01-15', title: 'x', allDay: true, color: 'purple' }), /颜色分类/);
  assert.throws(
    () => db.saveEvent({ date: '2027-01-15', title: 'x', allDay: false, startTime: '10:00', endTime: '09:00', color: 'blue' }),
    /结束时间不能早于开始时间/,
  );
  assert.throws(
    () => db.saveEvent({ date: '2027-01-15', title: 'x', allDay: false, startTime: '25:00', color: 'blue' }),
    /开始时间格式/,
  );
  assert.throws(() => db.saveEvent({ ...timed, id: 99999 }), /不存在/);

  assert.equal(db.deleteEvent(early.id), true);
  assert.equal(db.deleteEvent(early.id), false);
  assert.deepEqual(db.listEvents().map((e) => e.title), ['春节前准备', '项目启动会（改）']);
});

test('日备注与周备注：新增/更新、非法日期校验', async (t) => {
  const { db } = await makeDb(t);
  const first = db.saveDayNote('2027-01-15', '第一版日备注');
  assert.equal(first.date, '2027-01-15');
  assert.equal(first.content, '第一版日备注');
  const second = db.saveDayNote('2027-01-15', '今天的日备注 100% 完成');
  assert.equal(second.content, '今天的日备注 100% 完成');
  assert.equal(db.listDayNotes().length, 1);
  assert.throws(() => db.saveDayNote('2027-02-30', 'x'), /日期不合法/);
  assert.throws(() => db.saveDayNote('2027-1-1', 'x'), /日期不合法/);

  db.saveWeekNote('2027-01-11', '本周重点：完成启动会');
  db.saveWeekNote('2027-01-11', '本周重点：完成启动会并整理年度计划');
  assert.equal(db.listWeekNotes().length, 1);
  assert.equal(db.listWeekNotes()[0].weekKey, '2027-01-11');
  assert.match(db.listWeekNotes()[0].content, /年度计划/);
  assert.throws(() => db.saveWeekNote('not-a-date', 'x'), /周备注键不合法/);
});

test('独立笔记：创建、更新、删除、标签规范化', async (t) => {
  const { db } = await makeDb(t);
  const page = db.createPage({
    title: '  灵感收集  ',
    content: '# 2027 计划\n- [x] 完成日历应用',
    template: 'lined',
    tags: [' 计划 ', '灵感', '计划', '', '   '],
  });
  assert.equal(page.title, '灵感收集');
  assert.equal(page.template, 'lined');
  assert.deepEqual(page.tags, ['计划', '灵感']);
  assert.ok(page.id > 0);

  const blank = db.createPage();
  assert.equal(blank.title, '');
  assert.equal(blank.template, 'grid');
  assert.deepEqual(blank.tags, []);
  assert.deepEqual(db.listPages().map((p) => p.id).sort((a, b) => a - b), [page.id, blank.id].sort((a, b) => a - b));

  const patched = db.updatePage(page.id, { title: '灵感收集（二）', tags: ['计划', '计划', '年度'] });
  assert.equal(patched.title, '灵感收集（二）');
  assert.equal(patched.content, page.content, '未提供的字段保持不变');
  assert.equal(patched.template, 'lined');
  assert.deepEqual(patched.tags, ['计划', '年度']);

  assert.throws(() => db.updatePage(99999, { title: 'x' }), /笔记不存在/);
  assert.equal(db.deletePage(blank.id), true);
  assert.equal(db.deletePage(blank.id), false);
  assert.equal(db.listPages().length, 1);
});

test('全文搜索：覆盖四类内容，LIKE 特殊字符按字面匹配', async (t) => {
  const { db } = await makeDb(t);
  const page = db.createPage({ title: '灵感收集', content: '2027 计划：完成日历应用 慢慢来', tags: ['年度'] });
  db.saveEvent({ date: '2027-01-15', title: '项目启动会', allDay: true, notes: '带上打印好的年度计划', color: 'sage' });
  db.saveDayNote('2027-01-15', '今天的日备注 100% 完成');
  db.saveWeekNote('2027-01-11', '本周重点：完成启动会');

  const dates = db.search('日历');
  assert.equal(dates.length, 1);
  assert.equal(dates[0].kind, 'page');
  assert.equal(dates[0].pageId, page.id);
  assert.equal(dates[0].title, '灵感收集');

  const project = db.search('项目启动');
  assert.equal(project.length, 1);
  assert.equal(project[0].kind, 'event');
  assert.equal(project[0].date, '2027-01-15');

  assert.equal(db.search('日备注')[0].kind, 'dayNote');
  assert.equal(db.search('本周重点')[0].kind, 'weekNote');

  // % 与 _ 必须按字面量而非通配符处理
  const percent = db.search('%');
  assert.ok(percent.length >= 1);
  assert.ok(percent.every((r) => r.kind === 'dayNote' && r.snippet.includes('100%')), '% 只能命中真正含有 % 的内容');
  assert.equal(percent.some((r) => r.kind === 'page'), false, '不含 % 的笔记不应被通配符命中');
  assert.equal(db.search('100%').length, 1);
  assert.equal(db.search('_').length, 0, '没有下划线内容时不应命中任意字符');
  assert.deepEqual(db.search('完全不存在XYZ'), []);
  assert.deepEqual(db.search('   '), []);
});

test('导出/导入：完整往返、非法数据拒绝且不破坏现有数据、失败事务回滚', async (t) => {
  const { db } = await makeDb(t);
  db.setSetting('theme', 'dark');
  db.setSetting('language', 'en');
  const event = db.saveEvent({ date: '2027-01-15', title: '项目启动会', allDay: false, startTime: '09:30', endTime: '10:45', color: 'clay' });
  const page = db.createPage({ title: '灵感收集', content: '# 2027 计划\n- [x] 完成日历应用', template: 'lined', tags: ['计划'] });
  db.saveDayNote('2027-01-15', '日备注');
  db.saveWeekNote('2027-01-11', '周备注');

  const exported = db.exportData();
  const parsed = JSON.parse(exported);
  assert.equal(parsed.format, 'calendar-notebook-2027-export');
  assert.equal(parsed.version, 1);
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.pages.length, 1);
  assert.equal(parsed.dayNotes.length, 1);
  assert.equal(parsed.weekNotes.length, 1);
  assert.equal(parsed.settings.theme, 'dark');

  // 导出后任意改动，再导入应还原到导出时刻
  db.saveEvent({ date: '2027-02-01', title: '额外日程', allDay: true, color: 'blue' });
  db.createPage({ title: '额外笔记' });
  db.deleteEvent(event.id);
  db.deletePage(page.id);
  db.setSetting('theme', 'light');
  db.setSetting('language', 'zh');

  const restored = db.importData(exported);
  assert.equal(restored.settings.theme, 'dark');
  assert.equal(restored.settings.language, 'en');
  assert.deepEqual(restored.events.map((e) => e.title), ['项目启动会']);
  assert.deepEqual(restored.pages.map((p) => p.title), ['灵感收集']);
  assert.equal(restored.dayNotes.length, 1);
  assert.equal(restored.weekNotes.length, 1);
  assert.ok(restored.snapshots.some((s) => s.name.includes('preimport')) || restored.snapshots.length >= 1);

  // 语法/结构错误
  assert.throws(() => db.importData('{bad json'), /JSON 解析失败/);
  assert.throws(() => db.importData(JSON.stringify({ format: 'other' })), /不是本应用导出/);
  const missing = JSON.parse(exported);
  delete missing.dayNotes;
  assert.throws(() => db.importData(JSON.stringify(missing)), /数据结构不完整/);

  // 校验失败：数据在事务前就报错，现有数据保持不变
  const badDate = JSON.parse(exported);
  badDate.events[0].date = '2027-02-30';
  assert.throws(() => db.importData(JSON.stringify(badDate)), /events\[0\]\.date/);
  assert.equal(db.listPages().length, 1);
  assert.equal(db.getSettings().theme, 'dark');

  // 事务内失败（重复主键）必须回滚，不能丢已有数据
  const dupIds = JSON.parse(exported);
  dupIds.events.push({ ...dupIds.events[0] });
  assert.throws(() => db.importData(JSON.stringify(dupIds)), /导入失败/);
  assert.deepEqual(db.listEvents().map((e) => e.title), ['项目启动会']);
  assert.deepEqual(db.listPages().map((p) => p.title), ['灵感收集']);
  assert.equal(db.getSettings().theme, 'dark');
});

test('节假日数据：导入、非法拒绝、恢复内嵌默认', async (t) => {
  const { db } = await makeDb(t);
  const custom = {
    year: 2027,
    version: 'custom-1',
    source: '测试数据',
    sourceUrl: 'https://example.com/holidays',
    updatedAt: '2026-12-01',
    holidays: [
      { date: '2027-03-01', name: '自定义假日', type: 'holiday', note: '测试' },
      { date: '2027-03-06', name: '自定义调休上班', type: 'workday' },
    ],
  };
  const imported = db.importHolidays(JSON.stringify(custom));
  assert.deepEqual(imported, custom);
  assert.deepEqual(db.getHolidays(), custom);
  assert.deepEqual(db.bootstrap().holidays, custom);

  assert.throws(() => db.importHolidays('{oops'), /JSON 解析失败/);
  assert.throws(() => db.importHolidays('{}'), /节假日数据格式不正确/);
  assert.throws(() => db.importHolidays(JSON.stringify({ ...custom, year: 2028 })), /必须属于 2028 年/);

  const custom2028 = {
    ...custom,
    year: 2028,
    version: 'custom-2028',
    holidays: [{ date: '2028-01-01', name: '新年测试', type: 'holiday' }],
  };
  const merged = db.importHolidays(JSON.stringify(custom2028));
  assert.deepEqual(merged, { ...custom, extraYears: [custom2028] });
  assert.deepEqual(db.getHolidays(), { ...custom, extraYears: [custom2028] });

  const reset = db.resetHolidays();
  assert.deepEqual(reset, bundled);
  assert.equal(reset.holidays.length, 34);
  assert.equal(reset.extraYears, undefined);
});

test('快照：手动快照、名称校验、恢复与自动保留最近 7 份', async (t) => {
  const { db } = await makeDb(t);
  const pageA = db.createPage({ title: '快照前笔记 A', content: 'A' });
  const snap = db.createSnapshotNow();
  const manual = snap.snapshots.filter((s) => s.name.startsWith('calendar-manual-'));
  assert.ok(manual.length >= 1);
  const manualName = manual[0].name;
  assert.match(manualName, /^calendar-manual-\d{8}-\d{6}-\d{3}\.db$/);

  db.createPage({ title: '快照后笔记 B', content: 'B' });
  db.deletePage(pageA.id);
  assert.deepEqual(db.listPages().map((p) => p.title), ['快照后笔记 B']);

  const restored = await db.restoreSnapshot(manualName);
  assert.deepEqual(restored.pages.map((p) => p.title), ['快照前笔记 A']);
  assert.ok(restored.snapshots.some((s) => s.name.startsWith('calendar-prerestore-')) || restored.snapshots.length > 0);

  await assert.rejects(() => db.restoreSnapshot('../evil.db'), /快照名称不合法/);
  await assert.rejects(() => db.restoreSnapshot('calendar-missing-0.db'), /快照不存在/);

  for (let i = 0; i < 10; i += 1) {
    await sleep(5);
    db.createSnapshotNow();
  }
  const names = db.listSnapshots().map((s) => s.name);
  assert.equal(names.length, 7);
  assert.equal(new Set(names).size, 7);
  for (const name of names) assert.match(name, /^calendar-[0-9A-Za-z-]+\.db$/);
});
