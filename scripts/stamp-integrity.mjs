#!/usr/bin/env node
/**
 * 把 release 产物与启动器的完整性标签设为 Medium。
 *
 * 背景：DSH 的工作区目录会被打上 Low Mandatory Level（沙箱 ACL），
 * 在其中直接生成的 exe 会继承 Low 完整性。Medium 进程里启动 Low 完整性
 * 的 NSIS 安装器时，它无法写入普通 %TEMP%（Medium，no-write-up），
 * 于是弹出 "NSIS Error: Error writing temporary file. Make sure your temp folder is valid."。
 * 把产物显式标记为 Medium 后，安装器可直接在资源管理器双击运行。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') {
  console.log('stamp-integrity: 仅 Windows 需要，跳过。');
  process.exit(0);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releaseDir = path.join(root, 'release');
const launcherExe = path.join(root, 'build', 'launcher', '启动 2027日历记事本.exe');

function runIcacls(args, label) {
  const res = spawnSync('icacls', args, { encoding: 'utf8', windowsHide: true });
  if (res.error) {
    console.error(`[stamp-integrity] ${label} 失败: ${res.error.message}`);
    process.exitCode = 1;
    return false;
  }
  if (res.status !== 0) {
    console.error(`[stamp-integrity] ${label} 失败 (exit ${res.status})`);
    console.error((res.stdout || '').trim());
    console.error((res.stderr || '').trim());
    process.exitCode = 1;
    return false;
  }
  console.log(`[stamp-integrity] ${label} -> Medium`);
  return true;
}

if (fs.existsSync(releaseDir)) {
  // 目录 + 全部子项；目录上保留 (OI)(CI) 继承，后续重新打包产生的新文件也会是 Medium。
  runIcacls(
    [releaseDir, '/setintegritylevel', '(OI)(CI)Medium', '/T', '/C', '/Q'],
    'release/（递归）',
  );
} else {
  console.log('[stamp-integrity] 未找到 release/，跳过。');
}

if (fs.existsSync(launcherExe)) {
  runIcacls([launcherExe, '/setintegritylevel', 'Medium', '/Q'], 'build/launcher/启动 2027日历记事本.exe');
}

if (process.exitCode) process.exit(process.exitCode);
