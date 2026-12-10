@echo off
setlocal EnableExtensions
title Nano Banana 3 Studio - Mise a jour

set "APP_DIR=%~dp0"
pushd "%APP_DIR%" >nul 2>&1
if errorlevel 1 (
  echo [ERREUR] Impossible d'acceder au dossier du script.
  pause
  exit /b 1
)

echo.
echo  ===================================================
echo   Nano Banana 3 Studio - Mise a jour securisee
echo  ===================================================
echo.
echo  [INFO] Vos travaux (outputs\), votre cle (.env) et
echo         runtime\ sont automatiquement preserves.
echo.

if not exist "%APP_DIR%.git" (
  echo [INFO] Ce dossier n'a pas ete installe via Git ^(archive ZIP^).
  echo.
  echo Pour mettre a jour sans rien perdre :
  echo   1. Telechargez la derniere Release ZIP sur GitHub.
  echo   2. Decompressez-la dans un nouveau dossier.
  echo   3. Copiez vos dossiers outputs\, runtime\ et votre fichier .env
  echo      depuis ce dossier vers le nouveau dossier, puis lancez start.bat.
  echo.
  popd >nul 2>&1
  pause
  exit /b 0
)

where git >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Git est introuvable dans le PATH.
  echo Installez Git ou mettez a jour via la Release ZIP sur GitHub.
  popd >nul 2>&1
  pause
  exit /b 1
)

REM Resolution du chemin complet de npm.cmd (indispensable pour eviter l'erreur npm-cli.js sur Windows)
set "NPM_CMD="
if exist "%APP_DIR%runtime\node.exe" goto :use_portable_npm

for /f "delims=" %%I in ('where npm.cmd 2^>nul') do (
  if not defined NPM_CMD set "NPM_CMD=%%I"
)
if defined NPM_CMD goto :run_update

echo [ERREUR] npm.cmd est introuvable. Lancez start.bat une fois pour installer Node.js portable.
popd >nul 2>&1
pause
exit /b 1

:use_portable_npm
set "PATH=%APP_DIR%runtime;%PATH%"
if exist "%APP_DIR%runtime\npm.cmd" set "NPM_CMD=%APP_DIR%runtime\npm.cmd"
if not defined NPM_CMD (
  for /f "delims=" %%I in ('where npm.cmd 2^>nul') do (
    if not defined NPM_CMD set "NPM_CMD=%%I"
  )
)

:run_update
echo [1/3] Telechargement de la derniere version (git pull)...
git pull --ff-only
if errorlevel 1 (
  echo.
  echo [ERREUR] git pull a echoue ^(modifications locales ou conflit^).
  echo Verifiez avec "git status" ou telechargez la derniere Release ZIP.
  popd >nul 2>&1
  pause
  exit /b 1
)

echo.
echo [2/3] Mise a jour des dependances (npm install)...
call "%NPM_CMD%" install
if errorlevel 1 (
  echo [ERREUR] Echec de npm install.
  popd >nul 2>&1
  pause
  exit /b 1
)

echo.
echo [3/3] Recompilation de production (npm run build)...
call "%NPM_CMD%" run build
if errorlevel 1 (
  echo [ERREUR] Echec de la compilation.
  popd >nul 2>&1
  pause
  exit /b 1
)

echo.
echo  ===================================================
echo   [OK] Mise a jour terminee ! Vos travaux sont intacts.
echo   Vous pouvez maintenant relancer start.bat.
echo  ===================================================
echo.
popd >nul 2>&1
pause
