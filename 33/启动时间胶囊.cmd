@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (set "PY=python") else (set "PY=py -3.14")
%PY% -B -c "import sys; raise SystemExit(sys.version_info < (3, 10))" >nul 2>&1
if errorlevel 1 (
  echo 未找到 Python 3.10 或更高版本。
  pause
  exit /b 1
)
%PY% -B run.py --open %*
if errorlevel 1 pause
