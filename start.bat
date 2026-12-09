@echo off
setlocal EnableExtensions
title Nano Banana 3 Studio
cd /d "%~dp0"

set "PORT=3001"
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="PORT" if not "%%B"=="" set "PORT=%%B"
  )
)

echo.
echo  =============================================
echo   Nano Banana 3 Studio - Lanceur Portable
echo  =============================================
echo.

set "NODE_EXE="
set "NPM_CMD="

REM 1. Priorite au runtime portable local (runtime\node.exe)
if exist "%~dp0runtime\node.exe" (
  set "NODE_EXE=%~dp0runtime\node.exe"
  set "PATH=%~dp0runtime;%PATH%"
  if exist "%~dp0runtime\npm.cmd" set "NPM_CMD=%~dp0runtime\npm.cmd"
  echo [OK] Node.js portable detecte dans runtime\node.exe
) else (
  where node >nul 2>nul
  if not errorlevel 1 (
    set "NODE_EXE=node"
    set "NPM_CMD=npm"
    echo [OK] Node.js systeme detecte.
  ) else (
    echo [INFO] Node.js introuvable. Telechargement automatique de Node.js 22 LTS portable...
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$ErrorActionPreference='Stop';" ^
      "$ver='v22.17.1';" ^
      "$zip=Join-Path $env:TEMP ('node-' + $ver + '-win-x64.zip');" ^
      "$ext=Join-Path $env:TEMP ('node-' + $ver + '-extract');" ^
      "$url='https://nodejs.org/dist/' + $ver + '/node-' + $ver + '-win-x64.zip';" ^
      "Write-Host ('Telechargement de ' + $url);" ^
      "Invoke-WebRequest -Uri $url -OutFile $zip;" ^
      "if (Test-Path $ext) { Remove-Item -Recurse -Force $ext };" ^
      "Expand-Archive -Path $zip -DestinationPath $ext -Force;" ^
      "$inner=Get-ChildItem -Directory $ext | Select-Object -First 1;" ^
      "New-Item -ItemType Directory -Force -Path '%~dp0runtime' | Out-Null;" ^
      "Copy-Item -Recurse -Force (Join-Path $inner.FullName '*') '%~dp0runtime';" ^
      "Remove-Item -Force $zip; Remove-Item -Recurse -Force $ext;"
    if exist "%~dp0runtime\node.exe" (
      set "NODE_EXE=%~dp0runtime\node.exe"
      set "PATH=%~dp0runtime;%PATH%"
      if exist "%~dp0runtime\npm.cmd" set "NPM_CMD=%~dp0runtime\npm.cmd"
      echo [OK] Node.js portable installe dans runtime\
    ) else (
      echo [ERREUR] Impossible d'installer Node.js automatiquement.
      echo Installez Node.js 20+ depuis https://nodejs.org/ puis relancez start.bat.
      pause
      exit /b 1
    )
  )
)

REM 2. Installation des dependances si absentes
if not exist "%~dp0node_modules" (
  echo.
  echo [INFO] Installation des dependances npm ^(premier lancement uniquement^)...
  if "%NPM_CMD%"=="" (
    where npm >nul 2>nul && set "NPM_CMD=npm"
  )
  if "%NPM_CMD%"=="" (
    echo [ERREUR] npm introuvable pour installer node_modules.
    pause
    exit /b 1
  )
  call "%NPM_CMD%" install
  if errorlevel 1 (
    echo [ERREUR] Echec de npm install.
    pause
    exit /b 1
  )
)

REM 3. Build de production si absent
if not exist "%~dp0dist\index.html" set "NEED_BUILD=1"
if not exist "%~dp0dist-server\server\index.js" set "NEED_BUILD=1"
if defined NEED_BUILD (
  echo.
  echo [INFO] Compilation de l'application ^(premier lancement uniquement^)...
  if "%NPM_CMD%"=="" (
    where npm >nul 2>nul && set "NPM_CMD=npm"
  )
  call "%NPM_CMD%" run build
  if errorlevel 1 (
    echo [ERREUR] Echec de la compilation.
    pause
    exit /b 1
  )
)

echo.
echo [INFO] Demarrage du serveur sur http://localhost:%PORT%
echo [INFO] Vos images sont automatiquement enregistrees dans : %~dp0outputs
echo [INFO] Fermez cette fenetre (ou Ctrl+C) pour arreter l'application.
echo.

REM Ouvre automatiquement le navigateur apres 2 secondes
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:%PORT%"

"%NODE_EXE%" "%~dp0dist-server\server\index.js"

if errorlevel 1 (
  echo.
  echo [ERREUR] Le serveur s'est arrete avec une erreur.
  pause
)
