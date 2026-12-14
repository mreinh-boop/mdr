@echo off
rem IK-mat Kontroll lokal auf diesem PC starten (Testmodus, ohne Datenbank).
rem Daten liegen nur im Browser dieses PCs. Fenster offen lassen; schliessen beendet die App.
setlocal
set "NODE=C:\Claude\_tools\node\node.exe"
set "APP=%~dp0"
if "%APP:~-1%"=="\" set "APP=%APP:~0,-1%"
if not exist "%NODE%" (
  echo Node fehlt unter %NODE%
  pause
  exit /b 1
)
echo IK-mat Kontroll startet auf http://localhost:5174
echo Dieses Fenster offen lassen. Beenden: Fenster schliessen.
start "" "http://localhost:5174"
"%NODE%" "%APP%\node_modules\vite\bin\vite.js" "%APP%" --port 5174 --strictPort
pause
