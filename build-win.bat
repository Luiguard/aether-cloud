@echo off
echo ========================================================
echo Aether Cloud - Installer Builder (Windows)
echo ========================================================
echo.

node -v >nul 2>&1
if %errorlevel% neq 0 (
    echo [FEHLER] Node.js ist nicht installiert! Bitte laden Sie Node.js herunter und installieren Sie es: https://nodejs.org/
    pause
    exit /b
)

echo [1/3] Installiere Abhaengigkeiten...
call npm install --ignore-scripts

echo [2/3] Baue Windows .exe Installer...
call npm run build:win

echo.
echo [3/3] FERTIG!
echo Der Installer befindet sich im Ordner "dist".
pause
