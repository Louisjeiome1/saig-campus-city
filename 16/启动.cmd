@echo off
setlocal
cd /d "%~dp0"
where python >nul 2>nul
if not errorlevel 1 (
    python -B -X utf8 run.py
) else (
    py -3 -B -X utf8 run.py
)
if errorlevel 1 pause
