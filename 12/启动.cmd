@echo off
setlocal
cd /d "%~dp0"
python -B -X utf8 -c "import sys; sys.exit(sys.version_info < (3,12))" >nul 2>&1
if errorlevel 1 goto python_launcher
python -B -X utf8 run.py
goto done
:python_launcher
py -3 -B -X utf8 -c "import sys; sys.exit(sys.version_info < (3,12))" >nul 2>&1
if errorlevel 1 goto missing
py -3 -B -X utf8 run.py
goto done
:missing
echo Python 3.12 or newer is required.
pause
exit /b 1
:done
if errorlevel 1 pause
endlocal
