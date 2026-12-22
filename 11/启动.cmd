@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if exist "..\runtime\python.exe" (
  "..\runtime\python.exe" -B -X utf8 run.py %*
) else (
  python -B -X utf8 run.py %*
)
if errorlevel 1 pause
