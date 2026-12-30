// End-to-end check for the Supabase cloud to-do modal (renderer + preload + IPC).
// Usage: node scripts/e2e-cloud.mjs
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packagedExe = process.env.CALENDAR_E2E_EXE ? path.resolve(process.env.CALENDAR_E2E_EXE) : null;
const dataDir = path.join(root, packagedExe ? 'e2e-cloud-data-packaged' : 'e2e-cloud-data');
const shotsDir = path.join(root, packagedExe ? 'e2e-cloud-shots-packaged' : 'e2e-cloud-shots');
const port = 9337;
const logFile = path.join(root, 'e2e-cloud.log');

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
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJs(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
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

const clickText = (selector, text, index = 0) =>
  evalJs(`(() => {
  const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((el) => (el.textContent || '').trim().includes(${JSON.stringify(text)}) && !el.disabled);
  const el = els[${index}];
  if (!el) return false;
  el.click();
  return true;
})()`);

const setControl = (selector, value, index = 0, blur = false) =>
  evalJs(`(() => {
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

const setBounds = async (width, height) => {
  const script = [
    'Add-Type @"',
    'using System; using System.Runtime.InteropServices;',
    'public class Win32SizeCloud { [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint); }',
    '"@',
    `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*remote-debugging-port=${port}*' } | ForEach-Object {`,
    '  $gp = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue;',
    `  if ($gp -and $gp.MainWindowHandle -ne 0) { [Win32SizeCloud]::MoveWindow($gp.MainWindowHandle, 80, 80, ${width}, ${height}, $true) | Out-Null }`,
    '}',
  ].join('\n');
  spawnSync('powershell', ['-NoProfile', '-Command', script], { windowsHide: true, stdio: 'ignore' });
};

async function openCloud() {
  await waitFor(`!!document.querySelector('.cloud-trigger') && !document.querySelector('.cloud-modal')`, '云端按钮就绪且弹窗关闭');
  assert(await evalJs(`(() => { document.querySelector('.cloud-trigger').click(); return true; })()`), '点击云端按钮');
  await waitFor(`!!document.querySelector('.cloud-modal')`, '云端弹窗出现');
}

async function closeCloud() {
  await evalJs(`(() => { document.querySelector('.cloud-modal .modal-head .icon-btn')?.click(); return true; })()`);
  await waitFor(`!document.querySelector('.cloud-modal')`, '云端弹窗关闭');
}

async function run() {
  const childEnv = { ...process.env, CALENDAR_NOTEBOOK_DATA_DIR: dataDir, ELECTRON_ENABLE_LOGGING: '0' };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  const launchArgs = ['--no-sandbox', '--disable-gpu', '--remote-allow-origins=*', `--remote-debugging-port=${port}`];
  const launchFile = packagedExe ?? electronPath;
  if (!packagedExe) launchArgs.unshift('.');
  log(`launching ${launchFile} ${launchArgs.join(' ')} (packaged=${Boolean(packagedExe)})`);
  child = spawn(launchFile, launchArgs, { cwd: packagedExe ? path.dirname(packagedExe) : root, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false });
  let stderr = '';
  child.stderr.on('data', (d) => (stderr += d.toString()));
  child.stdout.on('data', (d) => (stderr += d.toString()));

  const wsUrl = await getWsUrl();
  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP WebSocket open timed out')), 15000);
    ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP WebSocket connection failed')); }, { once: true });
  });
  ws.onmessage = async (ev) => {
    let raw = ev.data;
    if (typeof raw !== 'string') raw = raw instanceof ArrayBuffer ? Buffer.from(raw).toString('utf8') : await raw.text();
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
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false });

  await step('打开云端弹窗，默认显示登录表单', async () => {
    await waitFor(`document.querySelectorAll('.month-cell').length === 42`, '月历就绪');
    await openCloud();
    const info = await evalJs(`({
      title: document.querySelector('.cloud-modal h2')?.textContent,
      emailLabel: [...document.querySelectorAll('.cloud-modal .field-label')].map((e) => e.textContent),
      loginSelected: document.querySelector('.cloud-modal .seg-btn')?.getAttribute('aria-selected'),
      modalWidth: document.querySelector('.cloud-modal').getBoundingClientRect().width,
    })`);
    assert(info.title === '云端待办', `标题应为云端待办，实际 ${info.title}`);
    assert(info.emailLabel.includes('邮箱') && info.emailLabel.includes('密码'), '显示邮箱与密码字段');
    assert(info.loginSelected === 'true', '默认选中登录');
    assert(info.modalWidth > 400 && info.modalWidth < 640, `弹窗宽度合理，实际 ${info.modalWidth}`);
    await screenshot('01-cloud-login.png');
  });

  await step('Escape 可关闭弹窗，再次打开', async () => {
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    await waitFor(`!document.querySelector('.cloud-modal')`, 'Esc 关闭云端弹窗');
    await openCloud();
    await waitFor(`!!document.querySelector('.cloud-auth-form input[type="email"]')`, '登录表单出现');
  });

  await step('注册表单校验：非法邮箱、过短密码', async () => {
    assert(await clickText('.cloud-tabs .seg-btn', '注册'), '切到注册');
    await waitFor(`document.querySelector('.cloud-tabs .seg-btn[aria-selected="true"]')?.textContent === '注册'`, '注册标签选中');
    assert(await setControl('.cloud-auth-form input[type="email"]', 'bad-email'), '填写非法邮箱');
    assert(await setControl('.cloud-auth-form input[type="password"]', '123'), '填写短密码');
    assert(await evalJs(`(() => { document.querySelector('.cloud-auth-form .cloud-submit').click(); return true; })()`), '提交注册');
    await waitFor(`document.querySelector('.cloud-auth-form .form-error')?.textContent.includes('正确的邮箱')`, '邮箱格式错误提示');
    assert(await setControl('.cloud-auth-form input[type="email"]', 'e2e-validation@example.com'), '填写合法邮箱');
    assert(await evalJs(`(() => { document.querySelector('.cloud-auth-form .cloud-submit').click(); return true; })()`), '再次提交注册');
    await waitFor(`document.querySelector('.cloud-auth-form .form-error')?.textContent.includes('至少需要 6 位')`, '密码过短提示');
    assert(await evalJs(`document.querySelector('.cloud-auth-form .cloud-submit').disabled === false`), '校验失败后按钮恢复可点');
    await screenshot('02-cloud-signup-validation.png');
  });

  await step('登录表单：空密码校验、显示/隐藏密码', async () => {
    assert(await clickText('.cloud-tabs .seg-btn', '登录'), '切回登录');
    assert(await setControl('.cloud-auth-form input[type="email"]', 'e2e-nonexistent-2027@example.com'), '填写邮箱');
    assert(await setControl('.cloud-auth-form input[type="password"]', ''), '清空密码');
    assert(await evalJs(`(() => { document.querySelector('.cloud-auth-form .cloud-submit').click(); return true; })()`), '空密码提交');
    await waitFor(`document.querySelector('.cloud-auth-form .form-error')?.textContent.includes('请输入密码')`, '空密码提示');
    assert(await clickText('.cloud-auth-form .link-btn', '显示'), '点击显示密码');
    await waitFor(`document.querySelector('.cloud-auth-form input[type="text"]') !== null`, '密码变为明文输入');
    assert(await setControl('.cloud-auth-form input[type="text"]', 'WrongPass-123456'), '填写错误密码');
    assert(await clickText('.cloud-auth-form .link-btn', '隐藏'), '点击隐藏密码');
    await waitFor(`document.querySelector('.cloud-auth-form input[type="password"]') !== null`, '密码恢复隐藏');
  });

  await step('真实 Supabase 登录失败时显示友好错误，不创建账号', async () => {
    assert(await evalJs(`(() => { document.querySelector('.cloud-auth-form .cloud-submit').click(); return true; })()`), '提交登录');
    await waitFor(
      `(() => {
        const btn = document.querySelector('.cloud-auth-form .cloud-submit');
        const err = document.querySelector('.cloud-auth-form .form-error');
        return btn && !btn.disabled && err && err.textContent.trim().length > 0;
      })()`,
      '服务器返回登录错误',
      30000,
    );
    const message = (await evalJs(`document.querySelector('.cloud-auth-form .form-error')?.textContent`)) || '';
    console.log(`\n  login error message: ${message}`);
    log(`login error message: ${message}`);
    assert(
      message.includes('邮箱或密码不正确') || message.includes('网络连接失败') || message.includes('操作太频繁'),
      `错误文案应经过友好映射，实际：${message}`,
    );
    const stillClosed = await evalJs(`document.querySelector('.cloud-modal') !== null && document.querySelector('.cloud-account') === null`);
    assert(stillClosed, '失败后仍停留在登录表单，未进入已登录界面');
    await screenshot('03-cloud-login-error.png');
  });

  await step('窄窗口（820px）下弹窗不溢出', async () => {
    await closeCloud();
    await send('Emulation.clearDeviceMetricsOverride');
    await setBounds(820, 560);
    await waitFor(`window.innerWidth <= 830`, '窗口缩到约 820 宽');
    await sleep(250);
    await openCloud();
    await sleep(200);
    const fit = await evalJs(`(() => {
      const m = document.querySelector('.cloud-modal').getBoundingClientRect();
      return { left: m.left, right: m.right, width: m.width, vw: window.innerWidth, overflow: document.documentElement.scrollWidth - window.innerWidth };
    })()`);
    assert(fit.left >= -1 && fit.right <= fit.vw + 1, `弹窗应完整在视口内，实际 ${JSON.stringify(fit)}`);
    assert(fit.overflow <= 1, `窄窗口下不应横向溢出，实际 ${fit.overflow}px`);
    await screenshot('04-cloud-narrow-820.png');
    await closeCloud();
    await setBounds(1440, 920);
    await sleep(300);
  });

  await step('暗色主题与英文界面下的云端弹窗', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false });
    assert(await clickText('.nav-tab', '设置'), '进入设置');
    await waitFor(`!!document.querySelector('.settings-view')`, '设置视图');
    assert(await clickText('.settings-view .seg-btn', '莫兰迪深色'), '切到深色主题');
    await waitFor(`document.documentElement.dataset.theme === 'dark'`, '深色主题生效');
    await openCloud();
    await sleep(200);
    await screenshot('05-cloud-dark-zh.png');
    await closeCloud();
    assert(await clickText('.settings-view .seg-btn', 'English'), '切到英文');
    await waitFor(`document.documentElement.lang === 'en'`, '英文生效');
    await openCloud();
    await waitFor(`document.querySelector('.cloud-modal h2')?.textContent === 'Cloud to-dos'`, '英文标题');
    const en = await evalJs(`({
      intro: document.querySelector('.cloud-intro')?.textContent,
      tabs: [...document.querySelectorAll('.cloud-tabs .seg-btn')].map((e) => e.textContent),
      labels: [...document.querySelectorAll('.cloud-modal .field-label')].map((e) => e.textContent),
    })`);
    assert(en.tabs.join('|') === 'Sign in|Sign up', `英文标签页正确，实际 ${en.tabs.join('|')}`);
    assert(en.labels.includes('Email') && en.labels.includes('Password'), '英文字段标签');
    assert(en.intro.includes('sync to-dos'), '英文说明文案');
    await screenshot('06-cloud-dark-en.png');
  });

  console.log('\nE2E_CLOUD_OK');
  console.log(`screenshots: ${shotsDir}`);
  if (pageErrors.length) console.log('pageErrors:', pageErrors);
  if (consoleErrors.length) console.log('consoleErrors:', consoleErrors);
  if (pageErrors.length || consoleErrors.length) throw new Error('Renderer reported runtime errors during cloud UI test');
}

try {
  await run();
  process.exitCode = 0;
} catch (err) {
  console.error('\nE2E_CLOUD_FAILED:', err?.stack ?? err);
  log(`FAILED: ${err?.stack ?? err}`);
  try {
    if (ws && ws.readyState === 1) {
      const info = await evalJs(`({ url: location.href, text: document.body?.innerText?.slice(0, 1600), theme: document.documentElement.dataset.theme, lang: document.documentElement.lang })`);
      console.error('page state at failure:', JSON.stringify(info));
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotsDir, 'failure.png'), Buffer.from(shot.data, 'base64'));
    }
  } catch (diagErr) {
    console.error('failed to collect failure diagnostics:', diagErr?.message ?? diagErr);
  }
  process.exitCode = 1;
} finally {
  try {
    ws?.close();
  } catch {}
  try {
    if (child && child.exitCode === null) {
      child.kill();
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(4000)]);
    }
  } catch {}
  if (packagedExe) {
    // 打包版由“启动 2027日历记事本.exe”拉起 app-runtime.exe，按调试端口回收整棵进程。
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
