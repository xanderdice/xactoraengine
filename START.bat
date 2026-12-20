@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 o superior no encontrado. Instalar desde https://nodejs.org/
  pause
  exit /b 1
)
node tools\ensure-build.js
if errorlevel 1 (
  echo ERROR: No se pudo generar el motor. El editor no se iniciara.
  pause
  exit /b 1
)
node editor\server.js --open %*
if errorlevel 1 pause
