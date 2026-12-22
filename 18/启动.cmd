@echo off
setlocal
cd /d "%~dp0"
title Tao Xian Ju - 18
where python >nul 2>nul
if errorlevel 1 goto launcher
python -B -X utf8 run.py
goto finish
:launcher
py -3 -B -X utf8 run.py
:finish
if errorlevel 1 pause
endlocal
