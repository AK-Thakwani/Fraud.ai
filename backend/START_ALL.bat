@echo off
REM 🚀 Fraud.ai System Startup (Windows)
REM Starts Express Backend + Python ML Scoring + AI Engine Scanners + Task Queue

echo.
echo =====================================================
echo 🚀 Starting Fraud.ai (WebSocket + AI)
echo =====================================================
echo.

REM Check Node.js
echo [1/5] Checking Node.js...
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo ❌ Node.js not installed
    exit /b 1
)
for /f "tokens=*" %%i in ('node -v') do set NODE_VER=%%i
echo ✅ Node.js %NODE_VER%
echo.

REM Check Python (prefer root .venv where ML dependencies live)
echo [2/5] Checking Python...
if exist "..\.venv\Scripts\python.exe" (
    set "PYTHON_CMD=..\.venv\Scripts\python.exe"
) else if exist "..\ai-engine\.venv\Scripts\python.exe" (
    set "PYTHON_CMD=..\ai-engine\.venv\Scripts\python.exe"
) else (
    where python >nul 2>nul
    if %errorlevel% neq 0 (
        where python3 >nul 2>nul
        if %errorlevel% neq 0 (
            echo ❌ Python not installed
            exit /b 1
        ) else (
            set PYTHON_CMD=python3
        )
    ) else (
        set PYTHON_CMD=python
    )
)
for /f "tokens=*" %%i in ('%PYTHON_CMD% --version') do set PYTHON_VER=%%i
echo ✅ Python %PYTHON_VER%
echo.

REM Install Node packages
echo [3/5] Installing Node packages...
if not exist "node_modules" (
    call npm install
)
echo ✅ Node packages ready
echo.

REM Install Python packages
echo [4/5] Installing Python packages...
%PYTHON_CMD% -m pip install -q -r "..\ai-engine\requirements.txt" >nul 2>&1
if %errorlevel% equ 0 (
    echo ✅ Python packages ready
) else (
    echo ⚠️  Some Python packages may need manual installation
    echo Run: %PYTHON_CMD% -m pip install -r "..\ai-engine\requirements.txt"
)
echo.

REM Start services
echo [5/5] Starting services...
echo =====================================================
echo.

REM Terminal 1: Express + WebSocket (Port 5000)
echo 📡 Starting Express Backend (Port 5000)...
start "Express Backend" cmd /k npm run start:cluster
timeout /t 2 /nobreak

REM Terminal 2: Python ML Scoring API (Port 5001)
echo 🤖 Starting ML Scoring Service (Port 5001)...
start "ML Service" cmd /k "%PYTHON_CMD% -m ml_service.api"
timeout /t 2 /nobreak

REM Terminal 3: Python AI Engine Scanners (Port 5002)
echo 🛡️ Starting AI Engine Scanners (Port 5002)...
start "AI Engine" cmd /k "cd /d ..\ai-engine && %PYTHON_CMD% api.py"
timeout /t 2 /nobreak

REM Terminal 4: Task Queue
echo 📋 Starting Task Queue Worker...
start "Task Queue" cmd /k npm run start:queue
timeout /t 2 /nobreak

echo.
echo =====================================================
echo ✅ ALL SERVICES STARTED
echo =====================================================
echo.
echo 📊 Services Running:
echo   🔴 Backend (Express + WebSocket): http://localhost:5000
echo   🔵 ML Scoring Service (Flask):    http://localhost:5001
echo   🟣 AI Engine Scanners (Flask):    http://localhost:5002
echo   🟢 Task Queue: Running in background
echo.
echo 🌐 Frontend should connect to: ws://localhost:5000
echo.
echo 📝 Check the windows opened above for logs
echo.
echo 💡 Quick test:
echo   curl http://localhost:5000/health
echo   curl http://localhost:5001/health
echo   curl http://localhost:5002/health
echo.
echo 🛑 To stop all services, close the windows OR:
echo   1. Stop Express: Ctrl+C in "Express Backend" window
echo   2. Stop ML API: Ctrl+C in "ML Service" window
echo   3. Stop AI Engine: Ctrl+C in "AI Engine" window
echo   4. Stop Queue: Ctrl+C in "Task Queue" window
echo.

pause
