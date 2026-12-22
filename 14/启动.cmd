@echo off
setlocal
pushd "%~dp0"
where python.exe >nul 2>nul
if errorlevel 1 (
    py -3 -B -X utf8 run.py
) else (
    python -B -X utf8 run.py
)
if errorlevel 1 pause
popd
