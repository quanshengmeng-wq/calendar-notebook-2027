# 2027 日历记事本（2027 Calendar Notebook）

一款本地离线、数据自持的日历记事本 Windows 桌面应用：Electron + React + TypeScript + SQLite（sql.js），把年历、月历、周计划、日程、独立笔记本、全文搜索和 PDF 打印收在一个窗口里。1.2.0 起不再局限于 2027 年，支持 1900–2100 年的多年度查看、填写与打印（应用名称保留“2027 日历记事本”品牌）。

## 功能

- **年历 / 月历 / 周计划**：任意支持年份的 12 个月总览，月历 42 格（含上下月日期也可直接点击）、农历、二十四节气、节日/休班标记，周视图时间轴与周备注。
- **多年度（1.2.0）**：支持 1900–2100 年。首次启动默认定位到“今天”（当前日期超出范围时回退）；月历头部可上/下一年、上/下个月，跨年翻页自动切换年份；年历头部提供年份下拉选择器（也有上一年/下一年按钮），年历格点击可进入对应月份；周计划可连续跨年翻到上一周/下一周；日程、当日备注、周备注、提醒、年份校验与搜索都按真实日期年份处理；打印与 PDF 预览可选择年览、某月或全部笔记的年份，导出文件名与页眉随所选年份变化；设置页“回到今天”始终回到真实今天。
- **日程与备注**：每日备注、每周备注、定时日程（标题、日期、时间范围、分类、备注、提前提醒），月历格与周视图同步显示；到点通过系统通知提醒。
- **独立笔记本**：多篇 Markdown 笔记，编辑/预览切换，方格/横线/空白纸张模板，标签与日期插入，工具栏提供加粗、标题、列表、待办与插入日期。
- **全文搜索**：跨笔记、日程、当日备注、周备注即时检索，结果可跳转定位。
- **打印与 PDF**：A4 浅色打印样张，支持年历总览、月历（含日程与当日备注）、单篇笔记、全部笔记合集；走系统打印/保存对话框。
- **备份与安全**：自动本地快照（保留最近 7 份）、JSON 数据导出/导入、应用内恢复快照；卸载默认不删除用户数据。
- **双语与主题**：简体中文 / English，莫兰迪浅色、莫兰迪深色与跟随系统，周一/周日开周可切换。
- **节假日数据**：内置 2027 年国务院办公厅节假日与调休安排，设置页可按年份导入同格式 JSON（单年或 `extraYears` 多年度），导入按年合并、同年覆盖、不同年份保留，恢复默认可清除额外年份；完全离线可用。
- **窗口与缩放（1.0.2）**：窗口可自由拖动边缘调整大小（最小约 820×520），记住上次位置与大小并在显示器变化时自动收回到可见区域；界面缩放 75%–175%，设置页与顶栏有 −/百分比（点击复位 100%）/+ 控件，支持 `Ctrl + 加号/减号/0`；窄窗口自动隐藏左侧栏、单列排版、顶栏图标化/换行，适配不同分辨率与 100%–175% 系统显示缩放。
- **云端待办与账户（1.0.3，Supabase）**：顶栏「云端」按钮打开弹窗，支持邮箱 + 密码登录/注册（含邮箱或密码错误、未验证邮箱、密码过短等中文/英文提示、显示/隐藏密码、Esc 关闭）；登录后可添加、勾选完成、删除、刷新云端待办，数据按用户隔离。Supabase 为可选功能，未配置时弹窗会给出明确提示。
- **家庭空间与多设备同步（1.1.0，Supabase）**：登录云端账户后可在设置页「家庭空间与多设备同步」创建或加入家庭空间（16 位邀请码，24 小时有效、成员可生成、所有者可撤销）；同一家庭空间内的日程（含提醒）、日备注、周备注、独立笔记、日历偏好设置和节假日数据会实时同步到多台设备。成员共享读写，所有者可管理成员与转让所有权；软删除保留 30 天回收站并可恢复；编辑冲突会保留本地版本为「（冲突副本 …）」并自动合并；前台实时、后台每 60 秒轮询重试；同步状态与待处理数量在设置页可见。未登录或未加入家庭空间时，本地日历、笔记与待办仍完全离线可用。

## 直接安装

Windows x64，发行文件位于 `release/`：

| 文件 | 用途 |
| --- | --- |
| `CalendarNotebook2027-Setup-1.2.0-x64.exe` | NSIS 安装版（1.2.0）：可选安装目录，默认装到 `%LOCALAPPDATA%\Programs\calendar-notebook-2027\`，创建桌面与开始菜单快捷方式，带“Uninstall 2027日历记事本.exe”卸载程序 |
| `CalendarNotebook2027-1.2.0-x64.zip` | 便携版：解压后运行 `启动 2027日历记事本.exe` |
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
npm run e2e          # 端到端冒烟测试（开发形态与打包形态通用，14 个场景）
npm run e2e:cloud    # 云端登录/注册弹窗与响应式 E2E（使用隔离测试数据，不创建真实账户）
```

### 云端待办（Supabase）配置

云端功能是可选模块，使用 [Supabase](https://supabase.com/) 的邮箱/密码认证与 Postgres 行级安全（RLS）。使用步骤：

1. 在 Supabase 创建一个免费项目，在 SQL Editor 中执行 `supabase/migrations/20261230145632_create_todos.sql`（`todos` 表与按 `auth.uid()` 隔离的 RLS 策略）。
2. 在 Authentication → Providers 中启用 Email 登录；是否需要邮箱确认由项目设置决定。
3. 在项目根目录创建 `.env.local`（已被 `.gitignore` 忽略，不要提交或发给别人）：

```dotenv
VITE_SUPABASE_URL=https://<PROJECT_REF>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<Supabase 控制台 Settings → API 的 publishable key>
```

4. 重新执行 `npm run build`（或重新打包）；发布版应用在构建时把上述两个公开配置写入渲染进程，不需要也不应把数据库密码、service role key 等私密信息放进应用。
5. 启动后点击顶栏「云端」→ 注册或登录。登录后可在弹窗中添加待办、点击勾选完成、删除或刷新；退出登录后会立即清空界面中的云端列表，但不会影响本地日历与笔记数据。

> 排错：如果登录提示“邮箱还没有验证”，请先打开注册邮件里的确认链接；如果提示“云端功能尚未配置”，说明构建时缺少 `.env.local` 中的两个变量；如只是网络不可用，界面会提示“网络连接失败，请检查网络后重试”。未登录时也可正常使用全部本地日历、笔记、搜索、打印与备份功能。
>
> **确认邮件点击后显示“网络连接断开”**：这是 Supabase 认证完成后的“跳转地址”不可达（默认 `Site URL` 为 `http://localhost:3000` 时常见），通常邮箱其实已经验证成功。请在 Authentication → URL Configuration 将 Site URL 设为浏览器能访问的地址（本机项目已设为 `https://supabase.com/`），然后直接关闭该网页，回到应用用邮箱和密码登录即可。

### 家庭空间与多设备同步（1.1.0）

1. 将迁移 `supabase/migrations/20261230160000_family_workspace_sync.sql` 应用到你的 Supabase 项目（本机项目已应用）：`npx supabase link --project-ref <PROJECT_REF>` 后执行 `npx supabase db push --remote`，或直接在 Supabase SQL Editor 中执行该迁移文件。
2. 在桌面端设置 →「家庭空间与多设备同步」点击「打开云端登录」，登录或注册邮箱账户（首次注册后需点击确认邮件链接）。
3. 登录后点击「创建家庭空间」；创建者在「家庭空间与多设备同步」中生成邀请码（16 位，24 小时有效、一次性使用），把邀请码发给家人/其他设备。对方在同一面板输入邀请码即可加入，加入后自动开始同步。
4. 同步范围：日程（含提醒）、日备注、周备注、独立笔记、日历设置、节假日数据；家庭空间内成员可读写共享内容，所有者（创建者）可管理成员、撤销邀请码、转让所有权。云端待办（「云端」按钮）仍为每个账户独立的私人待办，不进入家庭空间。
5. 同步冲突与删除：编辑冲突会把本地版本保留为标题带「（冲突副本 …）」的独立日程/笔记后再应用远端版本；删除进入回收站，保留 30 天，可在设置页恢复或彻底删除并同步到其他设备。
6. 同步触发：本地保存后约 0.5 秒自动同步；前台每 60 秒轮询一次；点击「立即同步」可手动触发。离线时本地继续可用，恢复网络后自动重试。**多设备实时同步依赖 Supabase Realtime 与 RLS，请确认迁移中的 publication 语句已执行。**
7. 未登录或未加入家庭空间时，桌面端所有本地日历、笔记、搜索、打印与备份功能照常离线可用。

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

- 产物输出目录：`release/`；文件名带版本号，当前为 `1.2.0`。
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

- 应用内设置 → “节假日数据”可导入同结构 JSON 或“恢复默认”，导入后即时生效，不联网抓取。JSON 顶层字段：`year`、`version`、`source`、`sourceUrl`、`updatedAt`、`holidays[]`、`workdays[]`（每项含 `date`、`name`、`type`、`note`）；可选 `extraYears` 数组存放其他年份（结构同年份数据）。
- 多年度规则（1.2.0）：年份范围为 1900–2100；单年 JSON 或 `extraYears` 内每个年份的 `holidays[].date` 必须属于该年份，所有年份间日期不可重复、年份不可重复；导入时按年份合并（覆盖同一年份、保留其他年份），主年份始终为内置的 2027 年数据；设置页显示当前已导入的所有年份与总放假/调休天数；恢复默认会清除额外年份。

## 项目结构

```
electron/            主进程、preload、SQLite 数据服务
src/                 React 渲染进程
  components/        Header、Sidebar、MonthView、WeekView、YearView、NotebookView、SearchView、SettingsView、PrintView 等
  lib/               日历/农历/节假日/日期/Markdown 工具
  shared/            主进程与渲染进程共享类型
  i18n.ts            中英文文案
scripts/             图标生成、节假日生成/校验、启动器、E2E 冒烟/云端测试
resources/           节假日 JSON 数据
supabase/            Supabase CLI 配置、todos 建表与家庭工作区同步迁移/RLS/RPC
tests/               Node 单元测试
build/               应用图标
release/             打包产物（安装版 / 便携 zip / win-unpacked）
```

云端相关源码：`src/hooks/useCloud.ts`（会话监听与 todos CRUD）、`src/components/CloudModal.tsx`（登录/注册与待办弹窗）、`src/components/FamilyPanel.tsx`（家庭空间/成员/邀请码/回收站）、`src/state/FamilySyncContext.tsx`（家庭同步状态与 Realtime）、`src/lib/supabase.ts`（客户端初始化）、`electron/sync.ts`（主进程同步引擎），类型声明在 `src/vite-env.d.ts`。数据库迁移 `supabase/migrations/20261230160000_family_workspace_sync.sql` 已推送到远程 Supabase 项目，包含 `workspaces`、`workspace_members`、`workspace_invites`、`events`、`pages`、`day_notes`、`week_notes`、`workspace_settings`、`workspace_holidays` 表及 RPC/RLS/Realtime。

## 已验证内容

- `npm run build`（Vite 渲染进程 + tsc 主进程）通过。
- `npm test`（1.2.0）：21 个测试全部通过——节假日数据校验（含 1900–2100 年份范围、extraYears 年份重复/日期归属校验、按年合并导入）、数据库层（多年度节假日导入/重置）、日程提醒字段、回收站/软删除与恢复清除、同步脏标记与快照、冲突副本、同步引擎双设备集成（内存 PostgREST 模拟：上传/拉取/设置与节假日同步/冲突副本/软删除传播/错误配置）。
- `npm run e2e`：开发构建 14 个场景全部通过（动态当前年月月历、通过年历年份下拉导航到 2027-01-15、月历/春节休班、当日备注、定时日程、周计划、年历、Markdown 笔记、全文搜索、设置、打印预览、刷新持久化、2028 年填写并持久化、真实窗口缩放与小屏布局）。
- 第 14 个场景用真实 Win32 `MoveWindow` 将窗口缩到约 900×620 与 820×520，校验顶栏图标化、侧栏隐藏、月历单列、年历/笔记/设置单列、110%/130% 缩放无横向溢出，并断言最小窗口外框约 820×520。
- 相同 14 步 E2E 分别针对开发构建与 `release/win-unpacked/启动 2027日历记事本.exe`（1.2.0）运行，全部通过（`E2E_SMOKE_OK`）；1.2.0 安装包未重复做 NSIS 安装后启动器验证。
- 1.0.3 云端 E2E（`npm run e2e:cloud`）：6 个场景全部通过——打开云端弹窗默认登录、Escape 关闭、注册表单非法邮箱/短密码校验、登录空密码与显示/隐藏密码、真实 Supabase 无效凭据返回“邮箱或密码不正确。”且不进入已登录态、820px 窄窗不溢出、深色主题与英文界面文案。测试不创建真实账号，不写入正式数据目录。
- 数据库迁移 `supabase/migrations/20261230145632_create_todos.sql` 已应用到远程 Supabase 项目：已确认 `todos` 表存在，未登录的 `anon` 请求被 RLS 拒绝（`42501 permission denied for table todos`）；策略要求 `auth.uid() = user_id`，启用 RLS 后未登录用户无法读写。登录后的增删改查界面已接入，但本轮未用真实用户邮箱走完整注册/登录/待办 CRUD 的端到端验证（需要可收确认邮件的邮箱，测试未创建真实账号）。
- 1.0.2 曾验证：NSIS 安装包默认 TEMP 下向导窗口正常显示（标题 `2027日历记事本 安装`），不再出现 NSIS 临时文件报错；`/S` 静默安装到默认目录并正常创建桌面与开始菜单快捷方式；从启动器启动后窗口标题为 `2027 日历记事本`。
- 1.1.0 远程 Supabase 迁移 `20261230160000_family_workspace_sync.sql` 已通过 `supabase db push --remote` 应用；事务内 RLS 冒烟测试通过（两用户家庭空间权限、邀请码兑换、非成员不可见/不可写、更新版本递增与 Realtime publication 均符合设计，测试后全部回滚未留下测试数据）。已登录个人账户存在（`6983825@qq.com`，邮箱已确认）；同步引擎已用双设备内存模拟验证，但未经真实登录会话在云上执行端到端写读测试。
- 1.1.0 打包（`npm run dist`）：生成 `CalendarNotebook2027-Setup-1.1.0-x64.exe`（130.2 MB）、`CalendarNotebook2027-1.1.0-x64.zip`（164.1 MB）与 `win-unpacked/`；安装包与主程序 FileVersion 均为 `1.1.0`，完整性标签均为 Medium；针对 `win-unpacked/启动 2027日历记事本.exe` 运行 `npm run e2e` 12 步全部通过（E2E_SMOKE_OK）。
- 1.2.0 多年度改造（2026-12-31）：桌面版支持 1900–2100 年查看、填写、搜索与打印（年历年份下拉、月历跨年翻页、周计划跨周连续、今天定位真实日期、节假日按年合并导入与打印年份选择）；`npm test` 21 项全部通过；开发构建与打包版 `release/win-unpacked/启动 2027日历记事本.exe` 均运行 14 步 E2E 全部通过（含 2028-03-08 写入当日备注与定时日程、打印年份切换、离开再回来后回填校验），并查看截图确认 2028 年事件在月历与详情中正常显示。`npm run dist` 生成 `CalendarNotebook2027-Setup-1.2.0-x64.exe`（136,491,344 字节，SHA-256 `23dd9b456304a1c7318e94984751e7bef0e87c685659569792e1165de67250d2`）、`CalendarNotebook2027-1.2.0-x64.zip`（172,099,039 字节，SHA-256 `fdb94b0006bd76204917e092e8d010e3cc9f4f3fc19b64e76d3972f443b0bf58`）与 `win-unpacked/`；主程序 FileVersion/ProductVersion 为 `1.2.0`，完整性标签 Medium。
- 1.1.0 待完成事项：真实登录会话下家庭空间 UI 的云上端到端验证（本轮无用户密码，未执行）；Android 真机安装与交互测试（本机 `adb devices` 无连接设备）；1.1.0 安装包尚未做静默安装复验证。
- 2026-12-31 已提交并推送 `6a6492d`（feat: 家庭空间同步 + Android 1.5.0）到 GitHub 与 Gitee 的 `main` 分支；已发布 `v1.5.0` Release：GitHub 附件 4 个（Android 1.5.0 release APK、debug APK、桌面 1.1.0 Setup 与便携版 zip），Gitee 附件 2 个（Android release/debug APK）。GitHub 与 Gitee 仓库均已于 2026-12-31 设为公开（Gitee 账号绑定微信后完成公开），Android 端「检查更新」可匿名查询两个平台的 Release API 并生效：已用匿名请求验证仓库页面 HTTP 200、v1.6.0 Release API HTTP 200 及附件（两平台各有 release/debug APK；Gitee 另含自动源码归档）可见、Gitee APK 下载 URL HTTP 200。
- Android 1.5.1（2026-12-31，同步正确性修复）：修复 day_notes/week_notes 批量 upsert 冲突键错误（改用 `workspace_id,date` / `workspace_id,week_key`，且不再携带本地随机 `id` 覆盖服务端主键），并将日/周备注冲突副本改为独立笔记页面（不再写入非法 `date` 值）；新增 `SyncRules.kt` 与 3 项 JVM 单元测试（共 9 项通过）。产物：release APK `release\CalendarNotebook2027-Android-1.5.1.apk`（6,921,732 字节，SHA-256 `fdf2961604052b754edcce3414e056f26ab8d89c58dbd177d5fafd13fdbf2ec2`，versionName 1.5.1 / versionCode 6，`apksigner verify` v2 通过）、debug APK `release\CalendarNotebook2027-Android-1.5.1-debug.apk`（9,363,309 字节，SHA-256 `1961878ac1590513a30aceae3041a9eafe3efc4390ead304a0267850b16f31e3`）。
- Android 1.5.0（2026-12-31，Room 本地数据库）：debug APK `release\CalendarNotebook2027-Android-1.5.0-debug.apk`（9,590,760 字节，SHA-256 `d61e542b0bfc36b9f109168f07bd37f9c79596b5f1d592d7c63f5f0bc1bbb115`）；**已签名 release APK** `release\CalendarNotebook2027-Android-1.5.0.apk`（6,921,732 字节，SHA-256 `32d5b1c1c7023a650bcb394463da513b14cc55717e3b1f83ccbb87d4d1a1618d`，`versionName=1.5.0`、`versionCode=5`），`apksigner verify` 通过 v2 方案校验；`assembleDebug`/`assembleRelease`/`testDebugUnitTest` 均成功，JVM 单元测试 6 项全部通过（版本比较 3 项 + 旧 SharedPreferences JSON 迁移解析 3 项）；已确认 `AppDatabase_Impl` 生成并打入 release APK 的 classes2.dex；仍无真机/模拟器运行验证。
- Android 1.4.0 已成功编译（2026-12-31）：debug APK `release\CalendarNotebook2027-Android-1.4.0-debug.apk`（9,542,800 字节，SHA-256 `08eb79f03ed9ed49dd22c543f595c2120050e9f156080acdc3da992e9b53085d`）；**已签名 release APK** `release\CalendarNotebook2027-Android-1.4.0.apk`（6,921,728 字节，SHA-256 `89bc980e6503631565dc42264348fed4287bb641934a8663c79bca29892aa741`，`versionName=1.4.0`、`versionCode=4`，包名 `com.personal.calendarnotebook2027`，`minSdk=26`、`targetSdk=35`），`apksigner verify` 通过 v2 方案校验（证书 SHA-256 `9ca6d72017bf85072a5b07140a09261015c13c992cc6879fc0c0827722e74e3c`）；未进行真机/模拟器运行验证。
- 1.0.3 安装包已静默安装到默认目录：安装器 exit code 0、完整性标签为 Medium；安装后的 `2027日历记事本.exe` FileVersion 为 `1.0.3`，桌面与开始菜单快捷方式均指向 `启动 2027日历记事本.exe`；即使环境里保留 `ELECTRON_RUN_AS_NODE=1`，通过启动器仍能正常打开窗口 `2027 日历记事本`。
- 卸载验证（1.0.2 时执行）：运行 `Uninstall 2027日历记事本.exe /currentuser /S` 后可清理安装目录、桌面/开始菜单快捷方式及卸载注册表项（卸载进程会先复制自身到临时目录再后台执行，需等待数秒）；随后重新安装最终版并确认可启动。

## Android 客户端（1.6.3）

源码位于 `android/`，使用 Kotlin + Jetpack Compose 实现（minSdk 26 / Android 8.0+，targetSdk 35，包名 `com.personal.calendarnotebook2027`，应用名 `2027 日历记事本`）。已实现：

- **1.6.3 月历假日标记显示修复**（2026-12-31）：修复 Android 月历日期格中「休 / 班」标记被下一行遮挡、只露出一小截的问题。日期格高度由 68dp 提高到 82dp，日期数字、农历/节气、休班标记分别固定行高（19sp / 12sp / 13sp），确保三层内容完整可见；空日期格同步调整高度保持网格对齐。验证：JVM 单元测试 14 项全通过、`assembleDebug`/`assembleRelease` BUILD SUCCESSFUL；`aapt2` 确认 versionCode 10 / versionName 1.6.3；`apksigner verify` v2 通过。产物：已签名 `release\CalendarNotebook2027-Android-1.6.3.apk`（6,938,116 字节，SHA-256 `eeb6ac1c499edf5f06d0aae72d09d856a226617b1c8242bad76a61548f127a44`）、debug `release\CalendarNotebook2027-Android-1.6.3-debug.apk`（9,379,693 字节，SHA-256 `a27433757c93e4495fd350d9cb839f4182f9ab27d3eafd6dce98bbb9854ce694`）。本机无真机/模拟器，未做设备实测截图对比。
- **1.6.2 英文界面即时生效修复**（2026-12-31）：修复设置页切到 English 后界面仍显示中文（此前需重启才生效）的问题。根因：`App()` 只在 `SideEffect` lambda 内读取 `store.language`，没有在组合作用域订阅语言状态，切换语言时 App 不重组、`I18n.language` 停留在旧的 `zh`。修复：在 `App()` 组合体内先 `val language = store.language` 再在 `SideEffect` 写入 `I18n.language`；并修正设置页页脚版本号改为读取 `BuildConfig.VERSION_NAME`（不再写死旧版本号）。验证：JVM 单元测试 14 项全通过（I18n 5 项）、`assembleDebug`/`assembleRelease` BUILD SUCCESSFUL；`aapt2` 确认 versionCode 9 / versionName 1.6.2；`apksigner verify` v2 通过。产物：已签名 `release\CalendarNotebook2027-Android-1.6.2.apk`（6,938,116 字节，SHA-256 `51132b0c95fb1361709c81fc261e49c5a4f91ca7c3021bdb79f71f0be5e2b299`）、debug `release\CalendarNotebook2027-Android-1.6.2-debug.apk`（9,379,697 字节，SHA-256 `f1f7e17e4ee4180e80af30c0c0308f8c0e8311f0e0e2b3aff97d470bcec7de3c`）。本机无真机/模拟器，未在设备上实测切换；此修复基于 Compose 状态订阅机制的确定性分析。
- **1.6.1 家庭空间跳转修复**（2026-12-31）：修复「账号已在家庭空间里，但手机停在加入页 / 输入邀请码后提示 `already_in_workspace` 且不跳转主页」的问题。进入加入页时自动检查云端成员关系并显示加载状态；登录后查询家庭空间改用带令牌自动刷新的 `authed` 请求，网络/令牌错误不再误清空已保存的 `workspaceId`；收到 `already_in_workspace` 后自动重新拉取成员关系并直接进入主页；邀请码错误改为友好提示，并新增「刷新家庭空间状态」按钮。验证：`testDebugUnitTest`（14 项）、`assembleDebug`、`assembleRelease` 全部 BUILD SUCCESSFUL；`aapt2` 确认 versionCode 8 / versionName 1.6.1；`apksigner verify` v2 通过。产物：已签名 `release\CalendarNotebook2027-Android-1.6.1.apk`（6,938,116 字节，SHA-256 `25ba4435d219640b9f3d6248146b9d0857c320000c628bffda97bc23e17d21be`）、debug `release\CalendarNotebook2027-Android-1.6.1-debug.apk`（9,627,697 字节，SHA-256 `2779a51574f952596d98b90077db21debe075d8819ebb3575b3c40b4bc0ef7ed`）。本机仍无真机/模拟器连接，未在设备上实测本修复；云端已确认 `6983825@qq.com` 是家庭空间 `d9d7152d-aa82-42f2-a5df-978fb75a2b9e` 的 owner，且 RLS 下成员/空间查询可返回该记录。
- **1.6.0 界面语言**（2026-12-31）：设置页新增「界面语言 / 与桌面端同步」切换（简体中文 / English），语言字段 `language` 随家庭设置同步双向生效；新增 `I18n.kt`（150 余条静态中→英翻译、动态日期/同步状态正则与 `Text` 包装组件）和 `I18nTest.kt`，JVM 单元测试共 14 项全通过。产物：已签名 release APK `release\CalendarNotebook2027-Android-1.6.0.apk`（6,938,116 字节，SHA-256 `33d88c2ab37702efc1a9ca0cb486103cd86c894eac32f5ec4870fc875a370c11`，versionCode 7 / versionName 1.6.0，v2 签名通过）、debug APK `release\CalendarNotebook2027-Android-1.6.0-debug.apk`（9,379,693 字节，SHA-256 `8954d57330dbfa02bf9b8480c4573b3630d9e8c0443b062c38874fd8343fae6e`）。提交 `c6ab8da` 已推送 GitHub / Gitee 并发布 **v1.6.0 Release**（GitHub 附件 2 个 APK；Gitee 附件 2 个 APK + 自动源码归档）：https://github.com/quanshengmeng-wq/calendar-notebook-2027/releases/tag/v1.6.0 · https://gitee.com/jonasmeng/calendar-notebook-2027/releases/tag/v1.6.0
- 邮箱/密码注册与登录（Supabase Auth）、创建家庭空间、生成 24 小时一次性邀请码、输入邀请码加入家庭空间
- 家庭空间成员管理（所有者在成员列表可将其他成员设为所有者/移出家庭空间）、未使用邀请码列表与撤销
- 家庭共享日历：月历网格、当日日程列表、日程新建/编辑/删除（含提醒选项）
- 当日备注、周备注、独立 Markdown 笔记的新建/编辑/删除
- 回收站：日程、笔记、当日备注、周备注删除后保留 30 天，可在「设置 → 回收站」恢复或彻底删除；已登录且配置云端时，彻底删除会先向云端写入删除墓碑，避免下次同步复活；同步时保留本地软删除记录用于回收站展示
- 家庭空间同步：日程、当日备注、周备注、笔记（启动时/手动/前台 60 秒/后台 WorkManager 约 15 分钟）；冲突时生成「冲突副本」
- 设置与节假日同步：深色主题、每周起始日（周一/周日）、显示节假日开关与桌面端互通；节假日数据集从家庭空间同步（新空间首次同步时上传内置的 2027 年官方节假日数据），月历中显示「休/班」标记与选中日期的节日名称及放假/调休说明
- 本地提醒（AlarmManager + 通知，开机后自动恢复）与通知权限引导
- 本地 Room（SQLite）数据库：日程、笔记、当日备注、周备注持久化到 `calendar_notebook.db`（四表整体事务替换；首次启动自动从旧 SharedPreferences JSON 迁移并清除旧内容键），认证/主题/节假日/农历缓存等设备与配置状态仍用 SharedPreferences
- 深色主题、中/英文界面（设置页可切换简体中文 / English，语言与桌面端 `language` 设置双向同步；界面上 150 余个静态标签与动态日期/同步状态文案已提供英文翻译）

构建方式（本机私有工具链在 `D:\AndroidToolchain`，JDK 17 + Gradle 8.11.1 + Android SDK 35 / Build-Tools 35.0.0 / Platform-Tools 37.0.4）：

```powershell
# 推荐：脚本会自动设置 JAVA_HOME / ANDROID_HOME / GRADLE_USER_HOME
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-android.ps1 assembleDebug
```

等价的手动命令：

```powershell
cd android
$env:JAVA_HOME = 'D:\AndroidToolchain\jdk17'
$env:ANDROID_HOME = 'D:\AndroidToolchain\sdk'
$env:GRADLE_USER_HOME = (Resolve-Path '.\.gradle-cache').Path
& 'D:\AndroidToolchain\gradle-8.11.1\bin\gradle.bat' --no-daemon --console=plain assembleDebug
```

APK 产物：`android\app\build\outputs\apk\release\app-release.apk`（已复制为 `release\CalendarNotebook2027-Android-1.6.3.apk`，使用本地发布密钥签名）；debug 版为 `release\CalendarNotebook2027-Android-1.6.3-debug.apk`。发布密钥与口令保存在本地 `android\keystore\` 与 `android\keystore.properties`（已 gitignore）。`app/build.gradle.kts` 从根目录 `.env.local` 读取公开的 Supabase URL 与 publishable key 写入 `BuildConfig`。本机无安卓模拟器/真机连接，未进行真机安装与交互测试。首次编译时 SDK Manager 下载 Platform 35 卡住，已从腾讯镜像手动安装 `platform-35_r02.zip` 与 `platform-tools_r37.0.4-win.zip` 到 `D:\AndroidToolchain\sdk`，随后 `assembleDebug` 成功（BUILD SUCCESSFUL）。

> 当前 Android 端为 1.6.3：内容数据已迁移到 Room（SQLite），首次启动会把旧版 SharedPreferences JSON 中的日程/笔记/备注迁移进 `calendar_notebook.db`；令牌、主题、节假日与农历缓存等仍保存在 SharedPreferences。设置同步当前覆盖主题、每周起始日、显示节假日、显示农历、显示二十四节气开关与界面语言（`language`，1.6.0 新增）；农历与节气为内置 2027 年离线数据，月历日期格与选中日期详情已支持显示。已加入「检查更新」（查询 GitHub / Gitee 最新 Release）、本地 release 签名配置、精确闹钟权限声明与设置页「电池优化与后台运行」入口；尚未在真机/模拟器安装验证，Room 迁移与同步流程未经真机运行验证。

## 已知说明

- 无代码签名证书，安装/启动可能出现 SmartScreen 或 SmartScreen 信誉提示。
- 打印与保存 PDF 使用系统打印/保存对话框；E2E 自动验证打印预览样张与 A4 布局，原生对话框中的最终保存动作需人工确认。
- 应用仅面向 2027 年公历；农历年份为丁未年，生肖为羊。
