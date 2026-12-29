@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist ".venv\advanced\Scripts\python.exe" (
  echo Missing .venv\advanced. Restore the advanced environment before launching.
  goto failed
)
".venv\advanced\Scripts\python.exe" -m backend.launch %*
if errorlevel 1 goto failed
exit /b 0
:failed
if /i not "%~1"=="--check" pause
exit /b 1
