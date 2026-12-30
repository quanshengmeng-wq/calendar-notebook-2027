// End-to-end smoke test for the Electron app (renderer + preload + main IPC).
// Usage:
//   node scripts/e2e-smoke.mjs                       # dev build via node_modules/electron
//   CALENDAR_E2E_EXE=<path-to-app.exe> node scripts/e2e-smoke.mjs   # packaged executable
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packagedExe = process.env.CALENDAR_E2E_EXE ? path.resolve(process.env.CALENDAR_E2E_EXE) : null;
const dataDir = path.join(root, packagedExe ? 'e2e-data-packaged' : 'e2e-data');
const shotsDir = path.join(root, packagedExe ? 'e2e-shots-packaged' : 'e2e-shots');
const port = 9335;
const logFile = path.join(root, 'e2e-smoke.log');
function log(msg) {
  fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${msg}\n`);
}

fs.rmSync(dataDir, { recursive: true, force: true });
fs.rmSync(shotsDir, { recursive: true, force: true });
fs.writeFileSync(logFile, '');
fs.mkdirSync(shotsDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let child;
let ws;
let nextId = 0;
const pending = new Map();
const pageErrors = [];
const consoleErrors = [];

async function getWsUrl() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) })).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // not ready yet
    }
    await sleep(500);
  }
  throw new Error('CDP page target not found');
}

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`CDP command timed out after 20s: ${method}`));
      }
    }, 20000);
    pending.set(id, {
      resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (err) => { clearTimeout(timer); reject(err); },
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJs(expression) {
  const res = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (res.exceptionDetails) {
    throw new Error(`Runtime exception: ${res.exceptionDetails.exception?.description ?? JSON.stringify(res.exceptionDetails)}`);
  }
  return res.result?.value;
}

async function waitFor(expression, label, timeout = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      if (await evalJs(expression)) return;
    } catch {
      // DOM not ready yet
    }
    await sleep(120);
  }
  throw new Error(`Timed out waiting for: ${label ?? expression}`);
}

function assert(cond, message) {
  if (!cond) throw new Error(`Assertion failed: ${message}`);
}

const clickText = (selector, text, index = 0) => evalJs(`(() => {
  const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((el) => (el.textContent || '').trim().includes(${JSON.stringify(text)}) && !el.disabled);
  const el = els[${index}];
  if (!el) return false;
  el.click();
  return true;
})()`);

const setControl = (selector, value, index = 0, blur = false) => evalJs(`(() => {
  const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
  if (!el) return false;
  el.focus();
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  ${blur ? 'el.blur();' : ''}
  return true;
})()`);

const setSelect = (selector, value, index = 0) => evalJs(`(() => {
  const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
  if (!el) return false;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`);

async function screenshot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(shotsDir, name), Buffer.from(res.data, 'base64'));
}

async function step(name, fn) {
  process.stdout.write(`- ${name} ... `);
  log(`STEP START: ${name}`);
  await fn();
  log(`STEP OK: ${name}`);
  console.log('ok');
}

async function run() {
  const childEnv = { ...process.env, CALENDAR_NOTEBOOK_DATA_DIR: dataDir, ELECTRON_ENABLE_LOGGING: '0' };
  // Some IDE / harness shells export ELECTRON_RUN_AS_NODE=1, which makes the
  // Electron binary behave like plain Node. Always launch the real app process.
  delete childEnv.ELECTRON_RUN_AS_NODE;
  const launchArgs = ['--no-sandbox', '--disable-gpu', '--remote-allow-origins=*', `--remote-debugging-port=${port}`];
  const launchFile = packagedExe ?? electronPath;
  if (!packagedExe) launchArgs.unshift('.');
  log(`launching ${launchFile} ${launchArgs.join(' ')} (packaged=${Boolean(packagedExe)})`);
  child = spawn(launchFile, launchArgs, {
    cwd: packagedExe ? path.dirname(packagedExe) : root,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: false,
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  child.stdout.on('data', (d) => { stderr += d.toString(); });

  log('waiting for CDP target');
  const wsUrl = await getWsUrl();
  log(`CDP target: ${wsUrl}`);
  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP WebSocket open timed out')), 15000);
    ws.addEventListener('open', () => { clearTimeout(timer); log('CDP socket open'); resolve(); }, { once: true });
    ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP WebSocket connection failed')); }, { once: true });
  });
  ws.onmessage = async (ev) => {
    let raw = ev.data;
    if (typeof raw !== 'string') {
      raw = raw instanceof ArrayBuffer ? Buffer.from(raw).toString('utf8') : await raw.text();
    }
    const msg = JSON.parse(raw);
    if (msg.id !== undefined && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
      else resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      pageErrors.push(d.exception?.description ?? d.text);
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    }
  };
  ws.onclose = (ev) => log(`CDP closed code=${ev.code} reason=${ev.reason}`);
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false });

  await step('应用启动并渲染当前年份与月份的月历', async () => {
    await waitFor(`document.querySelectorAll('.month-cell').length === 42`, '42 个月历格');
    const today = await evalJs(`(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1 }; })()`);
    const info = await evalJs(`({
      title: document.querySelector('.brand-title')?.textContent,
      titleText: document.querySelector('.view-title')?.textContent,
      days: [...document.querySelectorAll('.month-cell .cell-day')].map((e) => e.textContent),
    })`);
    assert(info.title.includes(String(today.y)), `品牌标题应包含当前年份 ${today.y}，实际 ${info.title}`);
    assert(info.titleText.includes(String(today.m)), `默认应显示当前月份 ${today.m}，实际 ${info.titleText}`);
    assert(info.days.includes('1'), '月历显示当月日期');
    await screenshot('01-month-initial.png');
  });

  await step('通过年历年份选择器导航到 2027-01-15', async () => {
    assert(await clickText('.nav-tab', '年历'), '切换到年历');
    await waitFor(`document.querySelectorAll('.year-month').length === 12`, '12 个月年历');
    assert(await setSelect('.year-view .year-select', '2027'), '年份下拉选择 2027');
    await waitFor(`document.querySelector('.year-view .view-title')?.textContent.includes('2027')`, '年历标题变为 2027');
    await waitFor(`document.querySelectorAll('.year-view .year-day').length > 400`, '年历日期格渲染');
    assert(await evalJs(`(() => {
      const btn = [...document.querySelectorAll('.year-view .year-day')].find((b) => (b.title || '').startsWith('2027-01-15'));
      if (!btn) return false;
      btn.click();
      return true;
    })()`), '点击 2027-01-15');
    await waitFor(`!!document.querySelector('.month-view') && document.querySelector('.view-title')?.textContent.includes('2027')`, '进入 2027 年 1 月月历');
    await waitFor(`document.querySelector('.detail-day-big')?.textContent === '15'`, '详情显示 15 日');
  });

  await step('切换到 2 月并校验春节放假加班标记', async () => {
    await evalJs(`document.querySelector('.month-view button[aria-label="下个月"]').click()`);
    await waitFor(`document.querySelector('.view-title')?.textContent.includes('2')`, '2 月标题');
    const feb = await evalJs(`({
      off: document.querySelectorAll('.month-cell .badge-off').length,
      work: document.querySelectorAll('.month-cell .badge-work').length,
      has27: [...document.querySelectorAll('.month-cell .cell-day')].some((e) => e.textContent === '27' && !e.closest('.month-cell').disabled),
    })`);
    assert(feb.off >= 5, `2 月应有春节假期标记，实际 ${feb.off}`);
    assert(feb.work >= 1, `2 月应有 2/14 调休上班标记，实际 ${feb.work}`);
    assert(feb.has27, '2 月应显示 27 日');
    await evalJs(`document.querySelector('.month-view button[aria-label="上个月"]').click()`);
    await waitFor(`document.querySelector('.view-title')?.textContent.includes('1')`, '回到 1 月');
  });

  await step('选择 2027-01-15 并写入当日备注', async () => {
    assert(await evalJs(`(() => {
      const cell = [...document.querySelectorAll('.month-cell')].find((c) => !c.disabled && c.querySelector('.cell-day')?.textContent === '15');
      if (!cell) return false;
      cell.click();
      return true;
    })()`), '找到 1 月 15 日格子');
    await waitFor(`document.querySelector('.detail-day-big')?.textContent === '15'`, '详情显示 15 日');
    assert(await setControl('.detail-panel textarea.day-textarea', '2027 第一次月度复盘：把重要的事写下来。', 0, true), '写入当日备注');
    await sleep(900);
    assert((await evalJs(`document.querySelector('.detail-panel textarea.day-textarea').value`)).includes('月度复盘'), '当日备注已回填');
    await screenshot('02-day-detail.png');
  });

  await step('通过弹窗新建定时日程并显示在当日列表', async () => {
    assert(await clickText('.events-section button', '添加日程'), '点击添加日程');
    await waitFor(`!!document.querySelector('.event-modal')`, '事件弹窗出现');
    assert(await setControl('.event-modal input.input-lg', '项目启动仪式'), '填写标题');
    const dateFields = await evalJs(`[...document.querySelectorAll('.event-modal select')].slice(0, 3).map((s) => s.value)`);
    assert(dateFields.join('-') === '2027-1-15', `弹窗日期默认应为 2027-1-15，实际 ${dateFields.join('-')}`);
    assert(await setControl('.event-modal input[type="time"]', '09:30', 0), '填写开始时间');
    assert(await setControl('.event-modal input[type="time"]', '10:45', 1), '填写结束时间');
    assert(await setControl('.event-modal textarea', '带上打印好的年度计划'), '填写备注');
    await evalJs(`document.querySelector('.event-modal .color-swatch.color-sage')?.click()`);
    assert(await clickText('.event-modal .modal-foot .btn-primary', '保存'), '点击保存');
    await waitFor(`!document.querySelector('.event-modal')`, '弹窗关闭');
    await waitFor(`[...document.querySelectorAll('.event-card-title')].some((e) => e.textContent.includes('项目启动仪式'))`, '当日列表出现日程');
    const eventText = await evalJs(`[...document.querySelectorAll('.event-card')].map((e) => e.textContent).join('\\n')`);
    assert(eventText.includes('09:30') && eventText.includes('10:45'), `日程时间显示完整: ${eventText}`);
    await screenshot('03-day-event.png');
  });

  await step('周计划视图显示该日程与周备注', async () => {
    assert(await clickText('.nav-tab', '周计划'), '切换到周计划');
    await waitFor(`document.querySelector('.week-view') && [...document.querySelectorAll('.timed-event-title')].some((e) => e.textContent.includes('项目启动仪式'))`, '周视图显示定时日程');
    await waitFor(`document.querySelector('.main-area').scrollTop === 0`, '周视图从顶部开始显示');
    // 聚焦底部周备注输入框时主区域会滚动到下方便于输入，这是正常交互；
    // 截图前回到顶部，便于检查标题、周切换与时间轴整体布局。
    assert(await setControl('.week-view .week-note-card textarea', '本周重点：完成启动仪式，并整理年度计划。', 0, true), '写入周备注');
    await sleep(900);
    assert((await evalJs(`document.querySelector('.week-view .week-note-card textarea').value`)).includes('本周重点'), '周备注已回填');
    await evalJs(`document.querySelector('.main-area').scrollTop = 0`);
    await sleep(100);
    await screenshot('04-week-view.png');
  });

  await step('年历视图显示 12 个月', async () => {
    assert(await clickText('.nav-tab', '年历'), '切换到年历');
    await waitFor(`document.querySelectorAll('.year-month').length === 12`, '12 个月年历');
    await waitFor(`document.querySelector('.main-area').scrollTop === 0`, '年历视图从顶部开始显示');
    await sleep(350);
    await screenshot('05-year-view.png');
  });

  await step('新建 Markdown 笔记并切换预览与横线模板', async () => {
    assert(await clickText('.nav-tab', '笔记本'), '切换到笔记本');
    await waitFor(`!!document.querySelector('.notebook-view')`, '笔记本视图');
    assert(await clickText('.nb-empty .btn-primary', '新建笔记'), '点击新建笔记');
    await waitFor(`!!document.querySelector('.nb-editor')`, '编辑器出现');
    assert(await setControl('.nb-title-input', '灵感收集', 0, true), '填写笔记标题');
    assert(await setControl('.nb-content-input', '# 2027 计划\n\n- 学会做手账\n- [x] 完成日历应用\n\n> 慢慢来，比较快。'), '填写 Markdown 正文');
    assert(await setControl('.nb-tags-input', '灵感, 计划', 0, true), '填写标签');
    await sleep(900);
    assert(await clickText('.nb-editor .seg-btn', '预览'), '切换到预览');
    await waitFor(`document.querySelector('.markdown-body h1')?.textContent === '2027 计划'`, 'Markdown 标题渲染');
    const md = await evalJs(`({
      checked: document.querySelector('.markdown-body input[type=checkbox]')?.checked,
      quote: document.querySelector('.markdown-body blockquote')?.textContent,
      listCount: document.querySelectorAll('.markdown-body li').length,
    })`);
    assert(md.checked === true && md.listCount >= 2 && md.quote.includes('慢慢来'), 'Markdown 任务列表和引用渲染正确');
    assert(await clickText('.nb-editor .seg-btn', '横线'), '切换到横线模板');
    await waitFor(`document.querySelector('.page-paper')?.classList.contains('template-lined')`, '纸张模板变为横线');
    await screenshot('06-notebook-preview.png');
  });

  await step('全文搜索命中笔记正文', async () => {
    assert(await clickText('.nav-tab', '搜索'), '切换到搜索');
    await waitFor(`!!document.querySelector('.search-view .search-box input')`, '搜索框出现');
    assert(await setControl('.search-view .search-box input', '日历'), '输入搜索词');
    await waitFor(`[...document.querySelectorAll('.result-card')].some((e) => e.textContent.includes('灵感收集'))`, '搜索结果含笔记');
    const count = await evalJs(`document.querySelectorAll('.result-card').length`);
    assert(count >= 1, '搜索结果数量 >= 1');
    await screenshot('07-search.png');
  });

  await step('设置页切换深色主题、英文并切回', async () => {
    assert(await clickText('.nav-tab', '设置'), '切换到设置');
    await waitFor(`!!document.querySelector('.settings-view')`, '设置视图');
    await screenshot('08-settings.png');
    assert(await clickText('.settings-view .seg-btn', '莫兰迪深色'), '选择深色主题');
    await waitFor(`document.documentElement.dataset.theme === 'dark'`, '主题变为深色');
    await sleep(300);
    await screenshot('09-dark-settings.png');
    assert(await clickText('.settings-view .seg-btn', 'English'), '切换英文');
    await waitFor(`document.documentElement.lang === 'en'`, '界面语言变为英文');
    await waitFor(`[...document.querySelectorAll('.nav-tab')].some((e) => e.textContent.includes('Year'))`, '导航翻译为英文');
    await screenshot('10-english.png');
    assert(await clickText('.settings-view .seg-btn', '简体中文'), '切回简体中文');
    await waitFor(`document.documentElement.lang === 'zh-CN'`, '界面语言恢复中文');
    assert(await clickText('.settings-view .seg-btn', '莫兰迪浅色'), '切回浅色主题');
    await waitFor(`document.documentElement.dataset.theme === 'light'`, '主题恢复浅色');
  });

  await step('打印预览覆盖层与 A4 样张渲染', async () => {
    assert(await clickText('.nav-tab', '年历'), '切到年历再打印');
    await waitFor(`!!document.querySelector('.year-view')`, '年历就绪');
    assert(await evalJs(`(() => { document.querySelector('.top-actions .btn-primary').click(); return true; })()`), '打开打印预览');
    await waitFor(`!!document.querySelector('.print-overlay .print-document')`, '打印文档渲染');
    const doc = await evalJs(`({
      text: document.querySelector('.print-document').textContent,
      months: document.querySelectorAll('.print-year-grid .print-month-title').length,
    })`);
    assert(doc.text.includes('2027'), '打印文档含 2027 标题');
    assert(doc.months === 12, `打印年历应包含 12 个月，实际 ${doc.months}`);
    await screenshot('11-print-preview.png');
    assert(await clickText('.print-toolbar .btn-ghost', '关闭'), '关闭打印预览');
    await waitFor(`!document.querySelector('.print-overlay')`, '打印预览关闭');
  });

  await step('刷新后日程、备注、笔记和设置持久化', async () => {
    await send('Page.reload');
    await waitFor(`!!document.querySelector('.year-view')`, '刷新后恢复上次停留的年历视图');
    assert(await clickText('.nav-tab', '月历'), '刷新后切回月历');
    await waitFor(`document.querySelectorAll('.month-cell').length === 42`, '刷新后月历重新渲染');
    assert(await evalJs(`(() => {
      const cell = [...document.querySelectorAll('.month-cell')].find((c) => !c.disabled && c.querySelector('.cell-day')?.textContent === '15');
      cell.click();
      return true;
    })()`), '刷新后再次选择 15 日');
    await waitFor(`document.querySelector('.detail-day-big')?.textContent === '15'`, '详情显示 15 日');
    await sleep(300);
    const persisted = await evalJs(`({
      dayNote: document.querySelector('.detail-panel textarea.day-textarea')?.value,
      events: [...document.querySelectorAll('.event-card')].map((e) => e.textContent).join('\\n'),
    })`);
    assert(persisted.dayNote.includes('月度复盘'), '当日备注持久化');
    assert(persisted.events.includes('项目启动仪式'), '日程持久化');
    assert(await clickText('.nav-tab', '笔记本'), '刷新后进入笔记本');
    await waitFor(`[...document.querySelectorAll('.nb-item')].some((e) => e.textContent.includes('灵感收集'))`, '笔记列表含新建笔记');
    assert(await clickText('.nb-item', '灵感收集'), '打开笔记');
    await waitFor(`!!document.querySelector('.nb-content-input')`, '笔记编辑器');
    const note = await evalJs(`({ content: document.querySelector('.nb-content-input').value, tags: document.querySelector('.nb-tags-input').value })`);
    assert(note.content.includes('2027 计划') && note.tags.includes('灵感'), '笔记正文与标签持久化');
    assert(await clickText('.nav-tab', '设置'), '进入设置检查持久化');
    await waitFor(`!!document.querySelector('.settings-view')`, '设置视图');
    const settings = await evalJs(`({ theme: document.documentElement.dataset.theme, lang: document.documentElement.lang })`);
    assert(settings.theme === 'light' && settings.lang === 'zh-CN', `刷新后设置应保持浅色中文，实际 ${JSON.stringify(settings)}`);
    await screenshot('12-after-reload.png');
  });

  await step('非 2027 年份（2028）也可填写日程与备注并跨视图保留', async () => {
    assert(await clickText('.nav-tab', '年历'), '切到年历');
    await waitFor(`!!document.querySelector('.year-view')`, '年历就绪');
    assert(await setSelect('.year-view .year-select', '2028'), '年份下拉选择 2028');
    await waitFor(`document.querySelector('.year-view .view-title')?.textContent.includes('2028')`, '年历标题变为 2028');
    await waitFor(`document.querySelectorAll('.year-view .year-day').length > 400`, '2028 年历日期格渲染');
    const clicked = await evalJs(`(() => {
      const btn = [...document.querySelectorAll('.year-view .year-day')].find((b) => (b.title || '').startsWith('2028-03-08'));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert(clicked, '点击 2028-03-08');
    await waitFor(`!!document.querySelector('.month-view') && document.querySelector('.view-title')?.textContent.includes('2028')`, '进入 2028 年 3 月月历');
    await waitFor(`document.querySelector('.detail-day-big')?.textContent === '8'`, '详情显示 8 日');
    assert(await setControl('.detail-panel textarea.day-textarea', '2028 年也能记下当天。', 0, true), '写入 2028 年当日备注');
    await sleep(900);
    assert(await clickText('.events-section button', '添加日程'), '点击添加日程');
    await waitFor(`!!document.querySelector('.event-modal')`, '事件弹窗出现');
    assert(await setControl('.event-modal input.input-lg', '2028 年度计划会议'), '填写 2028 年日程标题');
    const dateFields = await evalJs(`[...document.querySelectorAll('.event-modal select')].slice(0, 3).map((s) => s.value)`);
    assert(dateFields.join('-') === '2028-3-8', `弹窗日期默认应为 2028-3-8，实际 ${dateFields.join('-')}`);
    assert(await setControl('.event-modal input[type="time"]', '14:00', 0), '填写开始时间');
    assert(await setControl('.event-modal input[type="time"]', '15:30', 1), '填写结束时间');
    assert(await clickText('.event-modal .modal-foot .btn-primary', '保存'), '点击保存');
    await waitFor(`!document.querySelector('.event-modal')`, '弹窗关闭');
    await waitFor(`[...document.querySelectorAll('.event-card-title')].some((e) => e.textContent.includes('2028 年度计划会议'))`, '2028 年当日列表出现日程');
    await screenshot('12b-year-2028.png');

    // 打印预览的年份选择器应能独立切换年份并更新样张。
    assert(await clickText('.top-actions .btn-primary', '打印'), '打开打印预览');
    await waitFor(`!!document.querySelector('.print-overlay .print-document')`, '打印样张渲染');
    assert(await setSelect('.print-toolbar select.print-select', '2029'), '打印年份选择 2029');
    await waitFor(`document.querySelector('.print-overlay .print-document')?.textContent.includes('2029')`, '打印样张标题更新为 2029');
    assert(await clickText('.print-toolbar .btn-ghost', '关闭'), '关闭打印预览');

    // 离开再回到 2028-03-08，确认备注与日程已真正写入本地数据。
    assert(await clickText('.nav-tab', '年历'), '再次切到年历');
    await waitFor(`!!document.querySelector('.year-view')`, '年历就绪');
    assert(await setSelect('.year-view .year-select', '2028'), '再次选择 2028');
    await waitFor(`document.querySelector('.year-view .view-title')?.textContent.includes('2028')`, '年历标题为 2028');
    await waitFor(`document.querySelectorAll('.year-view .year-day').length > 400`, '2028 年历日期格渲染');
    assert(await evalJs(`(() => {
      const btn = [...document.querySelectorAll('.year-view .year-day')].find((b) => (b.title || '').startsWith('2028-03-08'));
      if (!btn) return false;
      btn.click();
      return true;
    })()`), '再次点击 2028-03-08');
    await waitFor(`!!document.querySelector('.month-view') && document.querySelector('.detail-day-big')?.textContent === '8'`, '回到 2028-03-08 详情');
    await sleep(300);
    const saved2028 = await evalJs(`({
      dayNote: document.querySelector('.detail-panel textarea.day-textarea')?.value,
      events: [...document.querySelectorAll('.event-card')].map((e) => e.textContent).join('\\n'),
    })`);
    assert(saved2028.dayNote.includes('2028 年也能记下当天。'), '2028 年当日备注持久化');
    assert(saved2028.events.includes('2028 年度计划会议') && saved2028.events.includes('14:00'), '2028 年日程与时间持久化');
  });

  await step('真实窗口可缩放、可自由调整大小且小屏布局不溢出', async () => {
    // Earlier steps emulate a fixed 1440x920 viewport for stable screenshots;
    // clear that so window bounds and page zoom are exercised for real.
    await send('Emulation.clearDeviceMetricsOverride');
    // Electron's page-level CDP endpoint has no Browser.setWindowBounds, so
    // resize the real Win32 window through user32.dll (matches dragging edges).
    const setBounds = async (width, height) => {
      const script = [
        'Add-Type @\"',
        'using System; using System.Runtime.InteropServices;',
        'public class Win32Size { [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint); }',
        '\"@',
        `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*remote-debugging-port=${port}*' } | ForEach-Object {`,
        '  $gp = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue;',
        `  if ($gp -and $gp.MainWindowHandle -ne 0) { [Win32Size]::MoveWindow($gp.MainWindowHandle, 80, 80, ${width}, ${height}, $true) | Out-Null }`,
        '}',
      ].join('\n');
      spawnSync('powershell', ['-NoProfile', '-Command', script], { windowsHide: true, stdio: 'ignore' });
    };

    await evalJs(`window.api.zoomReset()`);
    await waitFor(`(async () => Math.abs((await window.api.getZoom()) - 1) < 0.001)()`, '缩放重置为 100%');
    await sleep(300);

    // Zoom in through the same IPC the toolbar buttons use.
    const z = await evalJs(`window.api.zoomIn()`);
    assert(Math.abs(z - 1.1) < 0.001, `zoomIn 后应为 1.1，实际 ${z}`);
    await waitFor(`document.querySelector('.zoom-value')?.textContent === '110%'`, '工具栏显示 110%');
    await sleep(250);
    await screenshot('13-zoom-110.png');

    // Reset, then shrink to a 900px-wide window: sidebar collapses and nav
    // becomes icon-only, and the document must not overflow horizontally.
    const r = await evalJs(`window.api.zoomReset()`);
    assert(Math.abs(r - 1) < 0.001, 'zoomReset 后应为 1');
    await setBounds(900, 620);
    await waitFor(`window.innerWidth < 980`, '窗口缩小到 900 宽');
    await sleep(250);
    assert(await evalJs(`getComputedStyle(document.querySelector('.sidebar')).display === 'none'`), '900px 宽度下侧栏隐藏');
    const overflow900 = await evalJs(`document.documentElement.scrollWidth - window.innerWidth`);
    assert(overflow900 <= 1, `900px 宽窗口不应横向溢出，实际 ${overflow900}px`);
    await sleep(250);
    await screenshot('14-small-window-900.png');

    // Minimum supported size + month view: must become a single column.
    await setBounds(820, 520);
    await waitFor(`window.innerWidth <= 830`, '窗口缩小到 820 宽');
    const sizeAtMin = await evalJs(`({ w: window.innerWidth, h: window.innerHeight, ow: window.outerWidth, oh: window.outerHeight })`);
    assert(sizeAtMin.ow <= 860 && sizeAtMin.oh <= 560, `窗口应能缩到约 820x520，实际外框 ${sizeAtMin.ow}x${sizeAtMin.oh}`);
    await sleep(250);
    assert(await clickText('.nav-tab', '月历'), '切换到月历');
    await waitFor(`document.querySelectorAll('.month-cell').length === 42`, '小窗口月历渲染');
    const cols = await evalJs(`getComputedStyle(document.querySelector('.month-layout')).gridTemplateColumns.split(' ').filter(Boolean).length`);
    assert(cols === 1, `窄窗口月历应单列布局，实际 ${cols} 列`);
    const overflow820 = await evalJs(`document.documentElement.scrollWidth - window.innerWidth`);
    assert(overflow820 <= 1, `820px 宽窗口不应横向溢出，实际 ${overflow820}px`);
    await sleep(250);
    await screenshot('15-small-window-month.png');

    // Minimum window + 130% zoom (CSS viewport ~600px): topbar wraps, still no overflow.
    await evalJs(`(async () => { await window.api.zoomReset(); await window.api.zoomIn(); await window.api.zoomIn(); await window.api.zoomIn(); return window.api.getZoom(); })()`);
    await waitFor(`(async () => Math.abs((await window.api.getZoom()) - 1.3) < 0.001)()`, '缩放到 130%');
    await waitFor(`window.innerWidth < 650`, '130% 时 CSS 视口变窄');
    const overflowZoom = await evalJs(`document.documentElement.scrollWidth - window.innerWidth`);
    assert(overflowZoom <= 1, `820px + 130% 不应横向溢出，实际 ${overflowZoom}px`);
    await sleep(250);
    await screenshot('16-small-window-zoom-130.png');

    await evalJs(`window.api.zoomReset()`);
    await setBounds(1440, 920);
  });

  console.log('\nE2E_SMOKE_OK');
  console.log(`screenshots: ${shotsDir}`);
  if (pageErrors.length) console.log('pageErrors:', pageErrors);
  if (consoleErrors.length) console.log('consoleErrors:', consoleErrors);
  if (pageErrors.length || consoleErrors.length) {
    throw new Error('Renderer reported runtime errors during smoke test');
  }
}

try {
  await run();
  process.exitCode = 0;
} catch (err) {
  console.error('\nE2E_SMOKE_FAILED:', err?.stack ?? err);
  log(`FAILED: ${err?.stack ?? err}`);
  try {
    if (ws && ws.readyState === 1) {
      const info = await evalJs(`({ url: location.href, text: document.body?.innerText?.slice(0, 1200), html: document.body?.innerHTML?.slice(0, 800), theme: document.documentElement.dataset.theme, lang: document.documentElement.lang })`);
      console.error('page state at failure:', JSON.stringify(info));
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotsDir, 'failure.png'), Buffer.from(shot.data, 'base64'));
    }
  } catch (diagErr) {
    console.error('failed to collect failure diagnostics:', diagErr?.message ?? diagErr);
  }
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  try {
    if (child && child.exitCode === null) {
      child.kill();
      await Promise.race([
        new Promise((resolve) => child.once('exit', resolve)),
        sleep(4000),
      ]);
    }
  } catch {}
  if (packagedExe) {
    // 打包版可能经由“启动 2027日历记事本.exe”包装器启动：包装器会立刻退出，
    // 真正持有 CDP 端口的是它拉起的 app-runtime.exe 子进程，需要按调试端口回收整棵进程。
    try {
      spawnSync(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*remote-debugging-port=${port}*' -and $_.Name -notin @('node.exe','powershell.exe','pwsh.exe','cmd.exe') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
        ],
        { windowsHide: true, stdio: 'ignore' },
      );
    } catch {}
  }
  await sleep(300);
}
