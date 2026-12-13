@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist app.py goto missing
set "PYTHON=py -3"
py -3 -c "import sys;sys.exit(sys.version_info < (3,10))" >nul 2>&1
if not errorlevel 1 goto run
set "PYTHON=python"
python -c "import sys;sys.exit(sys.version_info < (3,10))" >nul 2>&1
if errorlevel 1 goto missing
:run
if /i "%~1"=="mysql" goto mysql
%PYTHON% app.py %*
if errorlevel 1 goto failed
exit /b 0
:mysql
if not exist ".venv\Scripts\python.exe" %PYTHON% -m venv .venv
if not exist ".venv\Scripts\python.exe" goto failed
".venv\Scripts\python.exe" -c "import fastapi,uvicorn,pymysql,cryptography" >nul 2>&1
if errorlevel 1 ".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto failed
".venv\Scripts\python.exe" app.py --mysql
if errorlevel 1 goto failed
exit /b 0
:missing
echo Extract the entire ZIP and install Python 3.10 or newer for localhost.
echo Opening the browser-only demo if available.
if exist index.html start "" "index.html"
pause
exit /b 1
:failed
echo See the error above. For the browser-only demo, open index.html.
pause
exit /b 1
