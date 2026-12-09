@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Leaf Lab
cd /d "%~dp0"

REM =====================================================================
REM  Leaf Lab launcher
REM
REM    run.bat        build the React frontend and serve everything
REM                   on http://localhost:8000
REM    run.bat dev    run the FastAPI reload server + the Vite dev server
REM
REM  The window always stays open at the end (pause), even after an error.
REM  It is safe to run again: existing installs are reused.
REM =====================================================================

set "VENV=.venv"
set "PY=%VENV%\Scripts\python.exe"
set "PYTHONUTF8=1"
set "PYTHONUNBUFFERED=1"
set "EXITCODE=0"

echo.
echo  ============================================================
echo    Leaf Lab - local dashboard for bean leaf classification
echo  ============================================================
echo.

REM ---------------------------------------------------------------------
REM 0. Auto-detect results folder & create .env
REM ---------------------------------------------------------------------
echo  [setup] Detecting results folder...
set "RESULTS_FOLDER="
if exist "results\comparison_table.csv" (
    set "RESULTS_FOLDER=%CD%\results"
) else if exist "..\results\comparison_table.csv" (
    set "RESULTS_FOLDER=%CD%\..\results"
) else (
    REM Search up to 3 levels up
    for /d %%a in (..\..\results ..\..\..\results ..\..\..\..\results) do (
        if exist "%%a\comparison_table.csv" if not defined RESULTS_FOLDER set "RESULTS_FOLDER=%%a"
    )
)

if not defined RESULTS_FOLDER (
    echo  [warn] results/comparison_table.csv not found next to run.bat.
    echo          You can set RESULTS_DIR manually in .env later.
) else (
    echo  [ok] Found results folder: %RESULTS_FOLDER%
    REM Create .env if missing, or update RESULTS_DIR
    if not exist ".env" (
        echo  [setup] Creating .env from .env.example...
        copy /y ".env.example" ".env" >nul
    )
    REM Update RESULTS_DIR in .env (works for both Windows and Unix paths)
    powershell -NoProfile -Command ^
        "(Get-Content .env -Raw) -replace '(?m)^RESULTS_DIR=.*$', 'RESULTS_DIR=%RESULTS_FOLDER:\=\\%' | Set-Content .env -Encoding utf8" 2>nul
    echo  [ok] .env updated with RESULTS_DIR=%RESULTS_FOLDER%
)

echo.

REM ---------------------------------------------------------------------
REM 1. Python
REM ---------------------------------------------------------------------
where python >nul 2>&1
if errorlevel 1 goto :no_python

python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>&1
if errorlevel 1 goto :bad_python

if exist "%PY%" goto :python_ok
echo  [setup] Creating the Python virtual environment .venv ...
python -m venv "%VENV%"
if errorlevel 1 goto :venv_failed
goto :python_ok

:python_ok
echo  [check] Python virtual environment ready

REM ---------------------------------------------------------------------
REM 2. Python libraries
REM ---------------------------------------------------------------------
"%PY%" -c "import fastapi, uvicorn, numpy, pandas, sklearn, scipy, PIL, torch, timm, multipart" >nul 2>&1
if not errorlevel 1 goto :libs_ok

echo  [setup] Missing Python libraries detected.
echo          Installing backend/requirements.txt.
echo          The first run can take a few minutes because torch is large.
echo.
"%PY%" -m pip install --upgrade pip --quiet --disable-pip-version-check --no-input
"%PY%" -m pip install -r backend\requirements.txt --progress-bar off --disable-pip-version-check --no-input
if errorlevel 1 goto :pip_failed
echo.
echo  [check] Python libraries installed

:libs_ok
echo  [check] Python libraries OK

REM ---------------------------------------------------------------------
REM 3. Node.js and frontend packages
REM ---------------------------------------------------------------------
where node >nul 2>&1
if errorlevel 1 goto :no_node
echo  [check] Node.js found

if exist "frontend\node_modules" goto :npm_ok
echo  [setup] Installing frontend dependencies with npm ...
pushd frontend
call npm.cmd install --no-fund --no-audit
if errorlevel 1 goto :npm_failed
popd
echo  [check] Frontend dependencies installed
goto :npm_ok

:npm_failed
popd
goto :npm_failed_msg

:npm_ok
echo  [check] Frontend dependencies OK
echo.

REM ---------------------------------------------------------------------
REM 4a. Development mode
REM ---------------------------------------------------------------------
if /I "%~1"=="dev" goto :dev_mode

REM ---------------------------------------------------------------------
REM 4b. Production mode: build once, serve static files from FastAPI
REM ---------------------------------------------------------------------
echo  [build] Building the frontend ...
pushd frontend
call npm.cmd run build
if errorlevel 1 goto :build_failed
popd
echo  [build] Frontend built in frontend\dist
echo.

echo  ============================================================
echo    Ready. Open http://localhost:8000
echo    Keep this window open. Press Ctrl+C to stop the server.
echo  ============================================================
echo.

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process 'http://localhost:8000'"

"%PY%" -m uvicorn app:app --host 127.0.0.1 --port 8000 --app-dir backend --log-level info

echo.
echo  Server stopped.
goto :end

REM ---------------------------------------------------------------------
REM Development mode: two separate windows
REM ---------------------------------------------------------------------
:dev_mode
echo  [start] Backend  : http://127.0.0.1:8000   (auto-reload)
echo  [start] Frontend : http://127.0.0.1:5173   (Vite, hot reload)
echo.
start "Leaf Lab backend" cmd /k "%PY% -m uvicorn app:app --reload --host 127.0.0.1 --port 8000 --app-dir backend"
start "Leaf Lab frontend" cmd /k "cd frontend && npm.cmd run dev"
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 4; Start-Process 'http://127.0.0.1:5173'"
echo  Two windows were opened. Close them to stop Leaf Lab.
goto :end

REM ---------------------------------------------------------------------
REM Error handling: print a clear message, never close silently
REM ---------------------------------------------------------------------
:no_python
set "EXITCODE=1"
echo  [ERROR] Python was not found.
echo          Install Python 3.10 or newer from https://www.python.org/
echo          and tick "Add python.exe to PATH" during installation.
goto :end

:bad_python
set "EXITCODE=1"
echo  [ERROR] Python 3.10 or newer is required. Current version:
python --version
goto :end

:venv_failed
set "EXITCODE=1"
echo  [ERROR] Could not create the virtual environment .venv
echo          Delete the .venv folder and try again, or run as administrator.
goto :end

:pip_failed
set "EXITCODE=1"
echo  [ERROR] pip install failed. Check your internet connection.
goto :end

:no_node
set "EXITCODE=1"
echo  [ERROR] Node.js was not found.
echo          Install Node.js 18 or newer from https://nodejs.org/ - choose the LTS version.
goto :end

:npm_failed_msg
set "EXITCODE=1"
echo  [ERROR] npm install failed. Check your internet connection.
goto :end

:build_failed
popd
set "EXITCODE=1"
echo  [ERROR] The frontend build failed.
goto :end

:end
echo.
if not "%EXITCODE%"=="0" echo  Something went wrong. Read the message above.
echo  This window stays open. Press any key to close it.
echo.
pause >nul
exit /b %EXITCODE%