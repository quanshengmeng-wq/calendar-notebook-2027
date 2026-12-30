# 2027 日历记事本（2027 Calendar Notebook）

一款本地离线、数据自持的 2027 年日历记事本 Windows 桌面应用：Electron + React + TypeScript + SQLite（sql.js），把年历、月历、周计划、日程、独立笔记本、全文搜索和 PDF 打印收在一个窗口里。

## 功能

- **年历 / 月历 / 周计划**：2027 年 12 个月总览，月历 42 格与农历、二十四节气、节日/休班标记，周视图时间轴与周备注。
- **日程与备注**：每日备注、每周备注、定时日程（标题、日期、时间范围、分类、备注），月历格与周视图同步显示。
- **独立笔记本**：多篇 Markdown 笔记，编辑/预览切换，方格/横线/空白纸张模板，标签与日期插入，工具栏提供加粗、标题、列表、待办与插入日期。
- **全文搜索**：跨笔记、日程、当日备注、周备注即时检索，结果可跳转定位。
- **打印与 PDF**：A4 浅色打印样张，支持年历总览、月历（含日程与当日备注）、单篇笔记、全部笔记合集；走系统打印/保存对话框。
- **备份与安全**：自动本地快照（保留最近 7 份）、JSON 数据导出/导入、应用内恢复快照；卸载默认不删除用户数据。
- **双语与主题**：简体中文 / English，莫兰迪浅色、莫兰迪深色与跟随系统，周一/周日开周可切换。
- **节假日数据**：内置 2027 年国务院办公厅节假日与调休安排，设置页可导入同格式 JSON 或恢复默认，完全离线可用。
- **窗口与缩放（1.0.2）**：窗口可自由拖动边缘调整大小（最小约 820×520），记住上次位置与大小并在显示器变化时自动收回到可见区域；界面缩放 75%–175%，设置页与顶栏有 −/百分比（点击复位 100%）/+ 控件，支持 `Ctrl + 加号/减号/0`；窄窗口自动隐藏左侧栏、单列排版、顶栏图标化/换行，适配不同分辨率与 100%–175% 系统显示缩放。

## 直接安装

Windows x64，发行文件位于 `release/`：

| 文件 | 用途 |
| --- | --- |
| `CalendarNotebook2027-Setup-1.0.2-x64.exe` | NSIS 安装版（1.0.2）：可选安装目录，默认装到 `%LOCALAPPDATA%\Programs\calendar-notebook-2027\`，创建桌面与开始菜单快捷方式，带“Uninstall 2027日历记事本.exe”卸载程序 |
| `CalendarNotebook2027-1.0.2-x64.zip` | 便携版：解压后运行 `启动 2027日历记事本.exe` |
| `win-unpacked/` | 未打包目录版，可直接运行其中的 `启动 2027日历记事本.exe` |

> **请始终从 `启动 2027日历记事本.exe` 或桌面/开始菜单快捷方式进入应用。** 同目录的 `2027日历记事本.exe` 是 Electron 运行时内核；启动器会先清掉 `ELECTRON_RUN_AS_NODE` 环境干扰，再以 `--no-sandbox` 拉起内核，绕开部分 Windows 机器上的 Chromium 沙箱崩溃（`STATUS_BREAKPOINT / 0x80000003`，即双击无反应）。
>
> 安装版与便携版均未做代码签名，首次运行时 Windows SmartScreen 可能提示，选择“更多信息 → 仍要运行”即可。

### 便携运行与数据位置

- 默认数据目录：`%APPDATA%\CalendarNotebook2027\`，其中 `calendar.db` 为 SQLite 数据库、`snapshots\` 为自动快照。卸载时默认保留该目录，避免误删日记与日程。
- 完全自包含运行（含浏览器配置与单实例锁）可设置环境变量：

```powershell
$env:CALENDAR_NOTEBOOK_DATA_DIR = "D:\MyCalendarData"
.\release\win-unpacked\启动 2027日历记事本.exe
```

设置后所有数据都写入该目录，不触碰 `%APPDATA%`。

## 开发

需要 Node.js 22.20+（已在 26.x 验证）与 npm。

```powershell
npm install
npm run dev          # Vite 开发服务器 + Electron 热启动
npm run build        # 构建渲染进程（Vite）与主进程（tsc）
npm start            # 按当前构建产物启动 Electron
npm test             # 单元测试：节假日校验、数据库/导入导出/搜索等
npm run e2e          # 端到端冒烟测试（开发形态与打包形态通用，12 个场景）
```

端到端测试针对打包后程序运行（脚本会去掉 `ELECTRON_RUN_AS_NODE`，并通过启动器拉起内核；结束时按调试端口回收整棵进程树）：

```powershell
$env:CALENDAR_E2E_EXE = (Resolve-Path '.\release\win-unpacked\启动 2027日历记事本.exe').Path
node scripts\e2e-smoke.mjs
```

也可以把 `CALENDAR_E2E_EXE` 指向已安装的启动器 `%LOCALAPPDATA%\Programs\calendar-notebook-2027\启动 2027日历记事本.exe`。

测试脚本会把数据隔离到项目内 `e2e-data*` 目录，并输出各步骤截图到 `e2e-shots*`，不会读写正式数据目录。

## 打包

```powershell
npm run dist         # 生成节假日数据 → 图标 → 构建 → 编译启动器 → NSIS 安装包 + zip 便携版 → stamp:integrity
npm run dist:dir     # 只生成 win-unpacked 目录版（同样会 stamp:integrity）
npm run stamp:integrity   # 单独给 release/ 与启动器打 Medium 完整性标签
```

- 产物输出目录：`release/`；文件名带版本号，当前为 `1.0.2`。
- 构建配置位于 `package.json` 的 `build` 字段（electron-builder 26.x，Windows x64 NSIS/zip），主进程可执行名为 `2027日历记事本`，启动器为 `启动 2027日历记事本.exe`。
- 应用图标由 `scripts/make-icon.mjs` 生成 `build/icon.png` / `build/icon.ico`。
- 如果 `electron-builder` 下载 Electron 时出现 `connect ETIMEDOUT ...:443`，先在国内镜像环境重试：`$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'`，再执行 `npm run dist`。
- **完整性标签注意事项（重要）**：在带有沙箱 ACL（Low Mandatory Level）的目录（例如 DSH/IDE 的工作区）里构建时，新生成的 exe 会继承 Low 完整性。Windows 不允许 Low 完整性的 NSIS 安装器写入普通 Medium 完整性的 `%TEMP%`，于是双击安装包会弹出 `NSIS Error: Error writing temporary file. Make sure your temp folder is valid.`。这不是安装包损坏，也不需要改系统 TEMP 权限——`npm run dist` 末尾的 `stamp:integrity` 会对 `release/`（含后续重新生成文件）和启动器执行 `icacls /setintegritylevel Medium`，保证安装包与程序以 Medium 完整性运行。手工打包前请确保 `release/` 目录本身已是 Medium 标签（`icacls release /setintegritylevel (OI)(CI)Medium`），再执行构建。

## 节假日数据

- 数据来源：国务院办公厅关于2027年部分节假日安排的通知（国办发明电〔2026〕10号，2026-11-05），来源链接记录在 JSON 的 `sourceUrl` 字段。
- 内置文件：`resources/holidays-2027.json`，共 29 个放假日、5 个调休上班日；打包时通过 `extraResources` 复制到 `resources/holidays-2027.json`。
- 校验与再生成：

```powershell
npm run validate:holidays   # 校验放假日历与官方通知是否一致（1/31 等调休上班）
npm run generate:holidays   # 从生成脚本重新产出 JSON
```

- 应用内设置 → “2027 节假日数据”可导入同结构 JSON 或“恢复默认”，导入后即时生效，不联网抓取。JSON 顶层字段：`year`、`version`、`source`、`sourceUrl`、`updatedAt`、`holidays[]`、`workdays[]`（每项含 `date`、`name`、`type`、`note`）。

## 项目结构

```
electron/            主进程、preload、SQLite 数据服务
src/                 React 渲染进程
  components/        Header、Sidebar、MonthView、WeekView、YearView、NotebookView、SearchView、SettingsView、PrintView 等
  lib/               日历/农历/节假日/日期/Markdown 工具
  shared/            主进程与渲染进程共享类型
  i18n.ts            中英文文案
scripts/             图标生成、节假日生成/校验、启动器、E2E 冒烟测试
resources/           节假日 JSON 数据
tests/               Node 单元测试
build/               应用图标
release/             打包产物（安装版 / 便携 zip / win-unpacked）
```

## 已验证内容

- `npm run build`（Vite 渲染进程 + tsc 主进程）通过。
- `npm test`：节假日数据校验与数据库层单元测试通过。
- `npm run e2e`：开发构建 12 个场景全部通过（月历/春节休班、当日备注、定时日程、周计划、年历、Markdown 笔记、全文搜索、设置、打印预览、刷新持久化、真实窗口缩放与小屏布局）。
- 第 12 个场景用真实 Win32 `MoveWindow` 将窗口缩到约 900×620 与 820×520，校验顶栏图标化、侧栏隐藏、月历单列、年历/笔记/设置单列、110%/130% 缩放无横向溢出，并断言最小窗口外框约 820×520。
- 相同 12 步 E2E 分别针对开发构建、`win-unpacked/启动 2027日历记事本.exe` 与 NSIS 安装后的启动器运行，全部通过（`E2E_SMOKE_OK`）。
- 1.0.2 NSIS 安装包：默认 TEMP 下向导窗口正常显示（标题 `2027日历记事本 安装`），不再出现 NSIS 临时文件报错；`/S` 静默安装到默认目录并正常创建桌面与开始菜单快捷方式；从启动器启动后窗口标题为 `2027 日历记事本`。
- 卸载验证：运行 `Uninstall 2027日历记事本.exe /currentuser /S` 后可清理安装目录、桌面/开始菜单快捷方式及卸载注册表项（卸载进程会先复制自身到临时目录再后台执行，需等待数秒）；随后重新安装最终版并确认可启动。

## 已知说明

- 无代码签名证书，安装/启动可能出现 SmartScreen 或 SmartScreen 信誉提示。
- 打印与保存 PDF 使用系统打印/保存对话框；E2E 自动验证打印预览样张与 A4 布局，原生对话框中的最终保存动作需人工确认。
- 应用仅面向 2027 年公历；农历年份为丁未年，生肖为羊。
