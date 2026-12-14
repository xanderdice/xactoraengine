@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 o superior no encontrado.
  exit /b 1
)
node --experimental-vm-modules tools\build.js
if errorlevel 1 (
  echo ERROR: no se completo el build.
  exit /b 1
)
echo Build listo en "%CD%\build"
echo Para abrir el editor compilado: START.bat --build
echo No abrir build\editor.html directamente. El editor requiere HTTP local.
