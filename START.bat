
@echo off
REM CareBridge Project Startup Script

echo.
echo ========================================
echo   CareBridge Project Startup
echo ========================================
echo.

REM Check if all directories exist
if not exist carebridge-backend (
    echo ERROR: carebridge-backend directory not found
    exit /b 1
)

if not exist carebridge-frontend (
    echo ERROR: carebridge-frontend directory not found
    exit /b 1
)

if not exist ml-service (
    echo ERROR: ml-service directory not found
    exit /b 1
)

REM ========================================
REM Kill existing processes on required ports
REM ========================================

echo Checking and freeing required ports...

for %%P in (8000 8080 5173) do (
    echo Checking port %%P...

    for /f "tokens=5" %%A in ('netstat -ano -p tcp ^| findstr /R /C:":%%P .*LISTENING"') do (
        if not "%%A"=="0" (
            if not "%%A"=="4" (
                echo Killing process PID %%A on port %%P...
                taskkill /F /PID %%A
            )
        )
    )
)

echo.
echo Ports checked. Starting services...
echo.

REM ========================================
REM Start services
REM ========================================

echo 1. Starting ML Service (Port 8000)...

start "CareBridge ML" cmd /k "cd /d "%~dp0ml-service" && venv\Scripts\python.exe main.py"

timeout /t 3 /nobreak >nul

echo 2. Starting Backend Service (Port 8080)...

start "CareBridge Backend" cmd /k "cd /d "%~dp0carebridge-backend" && .\mvnw.cmd spring-boot:run"

timeout /t 5 /nobreak >nul

echo 3. Starting Frontend Service (Port 5173)...

start "CareBridge Frontend" cmd /k "cd /d "%~dp0carebridge-frontend" && npm run dev"

echo.
echo ========================================
echo Services are starting in new windows...
echo ========================================
echo.
echo Frontend:  http://localhost:5173
echo Backend:   http://localhost:8080
echo ML Service: http://localhost:8000
echo.
echo Close any terminal to stop that service.
echo.
pause
