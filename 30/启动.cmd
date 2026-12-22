@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "APP_PYTHON=python"
if exist "..\.venv\Scripts\python.exe" set "APP_PYTHON=..\.venv\Scripts\python.exe"
"%APP_PYTHON%" -B -X utf8 run.py --open %*
if errorlevel 1 (
  echo Check Python and install the packages in requirements.txt first.
  pause
  exit /b 1
)
