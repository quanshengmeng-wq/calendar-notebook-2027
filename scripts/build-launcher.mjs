// 编译 Windows 启动器：先加 --no-sandbox 再拉起 Electron 运行时。
// 直接用 electron.exe 启动时，一些 Windows 机器上的 Chromium 沙箱会以
// STATUS_BREAKPOINT (0x80000003) 崩溃；在 main.ts 里 appendSwitch 已经太晚。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'build', 'launcher', 'Launcher.cs');
const icon = path.join(root, 'build', 'icon.ico');
const output = path.join(root, 'build', 'launcher', '启动 2027日历记事本.exe');

if (process.platform !== 'win32') {
  console.log('[build-launcher] 非 Windows 平台，跳过启动器编译');
  process.exit(0);
}
if (!fs.existsSync(source)) throw new Error(`找不到启动器源码: ${source}`);
if (!fs.existsSync(icon)) throw new Error(`找不到图标: ${icon}（先运行 npm run icon）`);

const cscCandidates = [
  path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
];
const csc = cscCandidates.find((candidate) => fs.existsSync(candidate));
if (!csc) throw new Error('找不到 .NET Framework 4.x 的 csc.exe，无法编译启动器');

execFileSync(
  csc,
  [
    '/nologo',
    '/target:winexe',
    '/optimize+',
    '/codepage:65001',
    `/win32icon:${icon}`,
    '/r:System.Windows.Forms.dll',
    `/out:${output}`,
    source,
  ],
  { stdio: 'inherit' },
);
console.log(`[build-launcher] 已生成 ${path.relative(root, output)} (${fs.statSync(output).size} B)`);
