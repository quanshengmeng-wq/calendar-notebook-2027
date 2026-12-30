# 2027 日历记事本 · Android 客户端（1.6.3）

Kotlin + Jetpack Compose 的安卓端，与桌面端共用同一个 Supabase 项目和家庭空间数据。

## 已实现

- 邮箱/密码注册、登录（Supabase Auth REST）
- 创建家庭空间、生成 24 小时一次性邀请码、输入邀请码加入
- 家庭空间成员管理：所有者可在成员列表将其他成员设为新所有者或移出空间；未使用邀请码列表与撤销
- 家庭日历（月历网格 + 当天日程）、日程新建/编辑/删除
- 当日备注、周备注、独立 Markdown 笔记（均可删除）
- 回收站：日程、笔记、当日备注、周备注删除后软删除并保留 30 天，可在「设置 → 回收站」恢复或彻底删除；彻底删除已登录用户的数据前先向云端写入墓碑，避免同步复活
- 家庭空间同步：日程、当日备注、周备注、笔记；冲突时保留「冲突副本」；同步后本地保留软删除条目用于回收站展示
- 设置与节假日同步：深色主题、每周起始日（周一/周日）、显示节假日、显示农历、显示二十四节气开关与桌面端互通；节假日数据集从家庭空间同步（新空间首次同步时上传内置的 2027 年官方节假日数据），月历显示「休/班」标记与选中日期的放假/调休说明
- 农历与节气：内置 2027 年全年农历与二十四节气离线数据（由桌面端同款 lunar-javascript 生成到 `assets/lunar-2027.json`）；月历日期格下方显示农历日期，节气日优先显示节气名；选中日期详情显示农历日期、节气与节日
- 本地定时提醒（AlarmManager + 通知），开机后自动恢复提醒计划；Android 12 及以下声明精确闹钟权限，Android 13+ 使用 `USE_EXACT_ALARM` 与通知权限；设置页提供通知授权与「电池优化与后台运行」入口，降低系统拦截提醒/后台同步的概率
- 后台周期同步（WorkManager，约 15 分钟一次）与前台启动同步
- 1.5.1 同步修复（2026-12-31）：`day_notes` / `week_notes` upsert 改用自然键冲突列（`workspace_id,date`、`workspace_id,week_key`），请求体不再携带本地随机 `id`，避免覆盖服务端主键/触发唯一约束冲突；日/周备注冲突副本改为另存独立笔记页面。新增 `SyncRules.kt` 与 `SyncRulesTest.kt`，JVM 单元测试 9 项全部通过；release APK 为 `release\CalendarNotebook2027-Android-1.5.1.apk`（versionCode 6 / versionName 1.5.1，v2 签名通过）。
- 检查更新：设置页一键查询 GitHub / Gitee 仓库的最新 Release（仓库发布 Release 且 tag 为 `vX.Y.Z` 时生效）；发现新版本时显示版本号与「前往下载」按钮，跳转浏览器打开 Release 页面。**GitHub 与 Gitee 仓库均已于 2026-12-31 设为公开，应用内匿名检查两个平台的 Release 均可正常工作（已匿名验证 v1.6.0 Release API 与 APK 下载均 HTTP 200）。** 2026-12-31 已发布 `v1.5.0` Release（GitHub 与 Gitee 均含 Android release/debug APK；GitHub 另含桌面端 1.1.0 安装包与便携版）
- 发布签名：release 构建使用本地 `android/keystore.properties` 配置的发布密钥（见下文「发布签名」）；已生成签名 release APK 并通过 `apksigner verify`
- 本地数据库（1.5.0）：日程、笔记、当日备注、周备注使用 Room（SQLite）持久化，数据库文件 `calendar_notebook.db`，四张内容表在同一事务内整体替换，避免半写入；首次启动自动从旧版 SharedPreferences JSON 迁移并清除旧内容键（令牌、主题、节假日缓存等设备/认证状态仍保存在 SharedPreferences）
- 深色主题、中/英文界面：设置页「界面语言」可切换简体中文 / English，语言字段 `language` 与桌面端同步；应用内 150 余条静态文案与日期、同步状态、成员/邀请/回收站等动态文案已内置英文翻译（`I18n.kt`）
- 1.6.3 月历休班标记完整显示（2026-12-31）：日期格高度由 68dp 提高到 82dp，日期数字、农历/节气、休班标记使用固定行高（19sp / 12sp / 13sp），空日期格同步 82dp，修复「休 / 班」被下一行裁掉只露一小截的问题。验证：JVM 单元测试 14 项通过、`assembleDebug`/`assembleRelease` 成功、`versionCode 10 / versionName 1.6.3`、`apksigner` v2 通过。产物：`release\CalendarNotebook2027-Android-1.6.3.apk`（6,938,116 字节，SHA-256 `eeb6ac1c499edf5f06d0aae72d09d856a226617b1c8242bad76a61548f127a44`）、`release\CalendarNotebook2027-Android-1.6.3-debug.apk`（9,379,693 字节，SHA-256 `a27433757c93e4495fd350d9cb839f4182f9ab27d3eafd6dce98bbb9854ce694`）。本机无真机/模拟器，未做设备实测截图对比。
- 1.6.2 界面语言即时生效修复（2026-12-31）：根因是 `App()` 只在 `SideEffect` lambda 里读取 `store.language`，没有在组合作用域订阅该状态，切换语言后 App 不重组、`I18n.language` 不会更新，所以界面仍显示中文（重启后才会变为英文）。修复为在 `App()` 组合体内先 `val language = store.language` 再在 `SideEffect { I18n.language = language }` 写入；设置页页脚版本号改为读取 `BuildConfig.VERSION_NAME`。验证：JVM 单元测试 14 项通过、`assembleDebug`/`assembleRelease` 成功、`versionCode 9 / versionName 1.6.2`、`apksigner` v2 通过。产物：`release\CalendarNotebook2027-Android-1.6.2.apk`（6,938,116 字节，SHA-256 `51132b0c95fb1361709c81fc261e49c5a4f91ca7c3021bdb79f71f0be5e2b299`）、`release\CalendarNotebook2027-Android-1.6.2-debug.apk`（9,379,697 字节，SHA-256 `f1f7e17e4ee4180e80af30c0c0308f8c0e8311f0e0e2b3aff97d470bcec7de3c`）。本机无真机/模拟器，未做设备实测。
- 1.6.1 家庭空间跳转修复（2026-12-31）：进入「加入家庭空间」页时先自动检查云端成员关系（显示「正在检查家庭空间…」），已加入则直接进入主页；`fetchWorkspaceMembership` 改用 `authed` 自动刷新过期令牌并区分网络失败，读取失败不再误清已保存的 `workspaceId`；输入邀请码遇到 `already_in_workspace` 时自动重新拉取成员关系并跳转主页；邀请码错误映射为友好提示；新增「刷新家庭空间状态」按钮。构建验证：`testDebugUnitTest` 14 项通过、`assembleDebug`/`assembleRelease` 成功、`versionCode 8 / versionName 1.6.1`、`apksigner` v2 通过。产物：`release\CalendarNotebook2027-Android-1.6.1.apk`（6,938,116 字节，SHA-256 `25ba4435d219640b9f3d6248146b9d0857c320000c628bffda97bc23e17d21be`）、`release\CalendarNotebook2027-Android-1.6.1-debug.apk`（9,627,697 字节，SHA-256 `2779a51574f952596d98b90077db21debe075d8819ebb3575b3c40b4bc0ef7ed`）。云端已确认 `6983825@qq.com` 是该家庭空间 owner，RLS 下成员/空间查询返回正常；本机无真机/模拟器，未做设备实测。
- 1.6.0 语言同步（2026-12-31）：新增 `I18n.kt`（150 余条中→英词典、动态正则与 `Text` 包装组件）及 `I18nTest.kt` 5 项测试；`Store.kt` 的 `SYNCED_SETTING_KEYS` 与设置同步逻辑支持 `language`；JVM 单元测试共 14 项通过。提交 `c6ab8da` 已推送 GitHub / Gitee 并发布 **v1.6.0 Release**（GitHub 附件 2 个 APK；Gitee 附件 2 个 APK + 自动源码归档）：https://github.com/quanshengmeng-wq/calendar-notebook-2027/releases/tag/v1.6.0 · https://gitee.com/jonasmeng/calendar-notebook-2027/releases/tag/v1.6.0

> 说明：设置同步当前覆盖主题、每周起始日、显示节假日、显示农历、显示二十四节气开关与界面语言（`language`，1.6.0 起）。云端待办（`todos`）仍只在桌面端的「云端」按钮中提供。

## 构建环境

本机工具链安装在 `D:\AndroidToolchain`（不修改系统环境变量）：

- JDK 17：`D:\AndroidToolchain\jdk17`
- Gradle 8.11.1：`D:\AndroidToolchain\gradle-8.11.1`
- Android SDK：`D:\AndroidToolchain\sdk`（platform-tools、platforms;android-35、build-tools;35.0.0）

`app/build.gradle.kts` 会从项目根目录的 `.env.local` 读取 `VITE_SUPABASE_URL` 与 `VITE_SUPABASE_PUBLISHABLE_KEY`（仅使用公开的 publishable key，不写入数据库密码或 service role key），生成 `BuildConfig.SUPABASE_URL / SUPABASE_KEY`。

## 构建 APK

在项目根目录运行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-android.ps1 assembleDebug
```

脚本会自动设置 `JAVA_HOME`、`ANDROID_HOME` 与 `GRADLE_USER_HOME` 后调用 `D:\AndroidToolchain\gradle-8.11.1\bin\gradle.bat`。也可在 `android\` 下手动执行等价命令：

```powershell
$env:JAVA_HOME = 'D:\AndroidToolchain\jdk17'
$env:ANDROID_HOME = 'D:\AndroidToolchain\sdk'
$env:GRADLE_USER_HOME = (Resolve-Path '.\.gradle-cache').Path
& 'D:\AndroidToolchain\gradle-8.11.1\bin\gradle.bat' --no-daemon --console=plain assembleDebug
```

产物：`android\app\build\outputs\apk\debug\app-debug.apk`（已复制到 `release\CalendarNotebook2027-Android-1.6.3-debug.apk`，9,379,693 字节，SHA-256 `a27433757c93e4495fd350d9cb839f4182f9ab27d3eafd6dce98bbb9854ce694`）。构建命令 `assembleDebug` 在 1.6.3 上编译成功（BUILD SUCCESSFUL）。本机当前没有连接的安卓设备或模拟器，尚未做 APK 安装后的界面与云同步实测。

### 发布签名与 release APK

- 发布密钥：`android\keystore\calendar-notebook-release.jks`（别名 `calendar2027`，RSA 2048，有效期 10000 天）；签名口令保存在 `android\keystore.properties`。两者均已加入 `.gitignore`，不要提交到仓库或发给他人；密钥丢失后新版本将无法覆盖安装旧版本。
- 构建签名 release：`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-android.ps1 assembleRelease`，产物 `android\app\build\outputs\apk\release\app-release.apk`，已复制到 `release\CalendarNotebook2027-Android-1.6.3.apk`（6,938,116 字节，SHA-256 `eeb6ac1c499edf5f06d0aae72d09d856a226617b1c8242bad76a61548f127a44`）。
- 签名校验：`apksigner verify --verbose --print-certs` → `Verifies`、`Verified using v2 scheme (APK Signature Scheme v2): true`，签名证书 SHA-256 `9ca6d72017bf85072a5b07140a09261015c13c992cc6879fc0c0827722e74e3c`（`CN=Calendar Notebook 2027`）。未启用 v1/v3 签名（minSdk 26 设备支持 v2）。
- JVM 单元测试：`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-android.ps1 testDebugUnitTest` → BUILD SUCCESSFUL，共 14 项全部通过：`VersionCompareTest` 3 项、`LegacyLocalParserTest` 3 项、`SyncRulesTest` 3 项（同步 upsert 冲突列/冲突副本标题）、`I18nTest` 5 项（中文透传、静态/动态英文翻译、提醒与删除后缀、未知文本回退）。

## 安装到安卓设备

1. 手机开启「USB 调试」并连接电脑，或把 APK 复制到手机后允许「安装未知来源应用」。
2. 使用 adb 安装：`adb install -r app\build\outputs\apk\debug\app-debug.apk`（本机尚未安装 adb 到 PATH 时，可使用 `D:\AndroidToolchain\sdk\platform-tools\adb.exe`）。
3. 打开应用，使用与桌面端相同的邮箱账户登录；若桌面端已创建家庭空间，登录后会自动进入；否则在「加入家庭空间」页创建家庭空间或输入邀请码加入。
4. 在「设置」中授予通知权限，即可接收日程提醒。

## 包信息

- 应用名称：`2027 日历记事本`
- 包名：`com.personal.calendarnotebook2027`
- minSdk：26（Android 8.0），targetSdk / compileSdk：35
- versionName：1.6.3（versionCode 10）
