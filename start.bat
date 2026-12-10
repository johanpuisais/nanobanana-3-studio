@echo off
setlocal EnableExtensions
title Nano Banana 3 Studio

set "APP_DIR=%~dp0"
pushd "%APP_DIR%" >nul 2>&1
if errorlevel 1 (
  echo [ERREUR] Impossible d'acceder au dossier du script.
  pause
  exit /b 1
)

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
if exist "%APP_DIR%runtime\node.exe" goto :use_portable_node

REM 2. Sinon recherche Node.js et npm.cmd systeme (chemins complets indispensables pour npm.cmd)
for /f "delims=" %%I in ('where node.exe 2^>nul') do (
  if not defined NODE_EXE set "NODE_EXE=%%I"
)
if defined NODE_EXE goto :resolve_system_npm

REM 3. Sinon telechargement automatique de Node.js 22 LTS portable dans runtime\
echo [INFO] Node.js introuvable. Telechargement automatique de Node.js 22 LTS portable...
set "NB3_RUNTIME=%APP_DIR%runtime"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $ver='v22.17.1'; $zip=Join-Path $env:TEMP ('node-' + $ver + '-win-x64.zip'); $ext=Join-Path $env:TEMP ('node-' + $ver + '-extract'); $url='https://nodejs.org/dist/' + $ver + '/node-' + $ver + '-win-x64.zip'; Write-Host ('Telechargement de ' + $url); Invoke-WebRequest -Uri $url -OutFile $zip; if (Test-Path $ext) { Remove-Item -Recurse -Force $ext }; Expand-Archive -Path $zip -DestinationPath $ext -Force; $inner=Get-ChildItem -Directory $ext | Select-Object -First 1; New-Item -ItemType Directory -Force -Path $env:NB3_RUNTIME | Out-Null; Copy-Item -Recurse -Force (Join-Path $inner.FullName '*') $env:NB3_RUNTIME; Remove-Item -Force $zip; Remove-Item -Recurse -Force $ext"

if exist "%APP_DIR%runtime\node.exe" goto :use_portable_node

echo [ERREUR] Impossible d'installer Node.js automatiquement.
echo Installez Node.js 20+ depuis https://nodejs.org/ puis relancez start.bat.
popd >nul 2>&1
pause
exit /b 1

:use_portable_node
set "NODE_EXE=%APP_DIR%runtime\node.exe"
set "PATH=%APP_DIR%runtime;%PATH%"
if exist "%APP_DIR%runtime\npm.cmd" set "NPM_CMD=%APP_DIR%runtime\npm.cmd"
echo [OK] Node.js portable detecte dans runtime\node.exe
goto :check_deps

:resolve_system_npm
for /f "delims=" %%I in ('where npm.cmd 2^>nul') do (
  if not defined NPM_CMD set "NPM_CMD=%%I"
)
if not defined NPM_CMD (
  for %%D in ("%NODE_EXE%") do (
    if exist "%%~dpDnpm.cmd" set "NPM_CMD=%%~dpDnpm.cmd"
  )
)
echo [OK] Node.js systeme detecte : "%NODE_EXE%"
goto :check_deps

:check_deps
if exist "%APP_DIR%node_modules" goto :check_build
echo.
echo [INFO] Installation des dependances npm (premier lancement uniquement)...
if not defined NPM_CMD (
  echo [ERREUR] npm.cmd introuvable pour installer node_modules.
  echo Reinstallez Node.js 20+ depuis https://nodejs.org/ puis relancez start.bat.
  popd >nul 2>&1
  pause
  exit /b 1
)
call "%NPM_CMD%" install
if errorlevel 1 (
  echo [ERREUR] Echec de npm install.
  popd >nul 2>&1
  pause
  exit /b 1
)

:check_build
set "NEED_BUILD="
if not exist "%APP_DIR%dist\index.html" set "NEED_BUILD=1"
if not exist "%APP_DIR%dist-server\server\index.js" set "NEED_BUILD=1"
if not defined NEED_BUILD goto :launch_server

echo.
echo [INFO] Compilation de l'application (premier lancement uniquement)...
if not defined NPM_CMD (
  echo [ERREUR] npm.cmd introuvable pour compiler l'application.
  popd >nul 2>&1
  pause
  exit /b 1
)
call "%NPM_CMD%" run build
if errorlevel 1 (
  echo [ERREUR] Echec de la compilation.
  popd >nul 2>&1
  pause
  exit /b 1
)

:launch_server
echo.
echo [INFO] Demarrage du serveur sur http://localhost:%PORT%
echo [INFO] Vos images sont automatiquement enregistrees dans : "%APP_DIR%outputs"
echo [INFO] Fermez cette fenetre (ou Ctrl+C) pour arreter l'application.
echo.

REM Ouvre automatiquement le navigateur apres 2 secondes
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:%PORT%"

"%NODE_EXE%" "%APP_DIR%dist-server\server\index.js"
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
  echo.
  echo [ERREUR] Le serveur s'est arrete avec une erreur ^(code %EXIT_CODE%^).
  pause
)

popd >nul 2>&1
exit /b %EXIT_CODE%
