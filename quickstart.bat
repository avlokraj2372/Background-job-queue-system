@echo off
REM Quick start script for QueueCTL on Windows

echo.
echo 🚀 QueueCTL - Quick Start Guide
echo ==================================
echo.

REM Check Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo ❌ Node.js is not installed. Please install Node.js 14+ first.
    exit /b 1
)

for /f "tokens=*" %%i in ('node --version') do set NODE_VERSION=%%i
echo ✅ Node.js version: %NODE_VERSION%
echo.

REM Install dependencies
echo 📦 Installing dependencies...
call npm install

if %errorlevel% neq 0 (
    echo ❌ Failed to install dependencies
    exit /b 1
)

echo.
echo ✅ Setup complete!
echo.
echo 📚 Next steps:
echo    1. Try enqueuing a job:
echo       node bin\queuectl.js enqueue "{"command":"echo hello"}"
echo.
echo    2. Start a worker:
echo       node bin\queuectl.js worker start
echo.
echo    3. Check status:
echo       node bin\queuectl.js status
echo.
echo    4. Run tests:
echo       node tests\manual-test.js
echo.
echo 📖 For more info, see README.md
echo.
