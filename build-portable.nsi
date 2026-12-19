Unicode true
Name "Listening"
Caption "Listening"
OutFile "dist\Listening.exe"
RequestExecutionLevel user
Icon "assets\icon.ico"
SilentInstall silent
AutoCloseWindow true
ShowInstDetails nevershow
InstallDir "$LOCALAPPDATA\Listening\app-1.8.0"

Var AppDir

Section
  StrCpy $AppDir "$LOCALAPPDATA\Listening\app-1.8.0"
  ; 首次运行或版本变化时才解压；之后直接复用，避免每次启动都写入约 240 MB。
  IfFileExists "$AppDir\resources\app.asar" launch 0
  RMDir /r "$AppDir"
  CreateDirectory "$AppDir"
  SetOutPath "$AppDir"
  File /r "dist\win-unpacked\*.*"
  WriteINIStr "$AppDir\Listening.version" "app" "version" "1.8.0"
launch:
  ExecWait '"$AppDir\Listening.exe"' $0
SectionEnd
