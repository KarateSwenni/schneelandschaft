@echo off
setlocal
cd /d "%~dp0"

set "ELECTRON=%~dp0node_modules\electron\dist\electron.exe"

if not exist "%ELECTRON%" (
  echo.
  echo   Electron ist noch nicht installiert.
  echo   Bitte einmalig in diesem Ordner ausfuehren:
  echo.
  echo       npm install
  echo.
  echo   Danach diese Datei erneut starten.
  echo.
  pause
  exit /b 1
)

start "Schneelandschaft" "%ELECTRON%" "%~dp0."
exit /b 0
