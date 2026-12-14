@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 o superior no encontrado. Instalar desde https://nodejs.org/
  pause
  exit /b 1
)
node tools\server.js --open %*
if errorlevel 1 pause
