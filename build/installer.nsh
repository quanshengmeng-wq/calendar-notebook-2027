; 让桌面/开始菜单快捷方式通过启动器进入应用。
; 启动器会带 --no-sandbox 拉起 2027日历记事本.exe，避免部分 Windows 机器上
; Chromium 沙箱以 STATUS_BREAKPOINT (0x80000003) 崩溃导致双击无反应。
!macro customInstall
  CreateShortCut "$newDesktopLink" "$INSTDIR\启动 2027日历记事本.exe" "" "$INSTDIR\启动 2027日历记事本.exe" 0 "" "" "${APP_DESCRIPTION}"
  ClearErrors
  WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
  CreateShortCut "$newStartMenuLink" "$INSTDIR\启动 2027日历记事本.exe" "" "$INSTDIR\启动 2027日历记事本.exe" 0 "" "" "${APP_DESCRIPTION}"
  ClearErrors
  WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
!macroend
